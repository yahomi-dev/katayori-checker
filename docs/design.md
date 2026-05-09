# アーキテクチャ

## ファイル構成と責務

| ファイル | 責務 |
|---|---|
| `manifest.config.ts` | MV3 manifest を typed に定義（`@crxjs/vite-plugin` の `defineManifest`）|
| `vite.config.ts` | Vite 設定。`crx()` プラグインで manifest と各エントリを処理 |
| `src/background.ts` | service worker。`chrome.action.onClicked` を受けて当該タブに `toggle` メッセージを送信するだけ |
| `src/content.ts` | UI ロジックの adapter 層。State 遷移・DOM 操作・イベント |
| `src/geometry.ts` | 純粋関数（`byAxis` / `orthogonal` / `coordOnAxis` / `mirrorPosition` / `elementCenter` / `documentSize`）と `Axis` / `Point` / `Rect` などの型 |
| `src/geometry.test.ts` | `geometry.ts` の vitest テスト |
| `src/content.css` | 補助線・ハイライト・バナーのスタイル |

popup は使わない。状態の永続化もしない。

## メッセージング

```
拡張アイコン
   │  chrome.action.onClicked
   ▼
background.ts ── chrome.tabs.sendMessage({type:'toggle'}) ──▶ content.ts
                                                              │
                                                              ▼
                                              state.mode に応じて
                                              startPicking() / stop()
```

メッセージは `{ type: 'toggle' }` の 1 種類のみ。Chrome 拡張 API 上での到達不可ページ（`chrome://` など）は background 側で `try/catch` して握りつぶす。

## 状態管理 (`content.ts` 内 `state.current`)

`AppState` は discriminated union。タグごとに必要なフィールドだけを持ち、不正な組み合わせ（`active` なのに `ui` がない、など）は型レベルで作れない。

```ts
type AppState =
  | { tag: 'idle' }
  | {
      tag: 'picking'
      ui: OverlayUi
      highlight?: HTMLDivElement
    }
  | {
      tag: 'active'
      ui: OverlayUi
      center: Point             // ドキュメント座標
      guides: Guide[]
      drag?: DragState          // 進行中のドラッグ
    }

type OverlayUi = {
  root: HTMLDivElement
  banner: HTMLDivElement
  resizeObserver: ResizeObserver
}
```

シングルトンは `const state: { current: AppState } = { current: { tag: 'idle' } }` で持ち、遷移は `state.current = ...` で差し替える。各イベントハンドラは先頭で `state.current.tag` を判定し早期リターンしてから narrowing 後のフィールドにアクセスする。`stop()` の網羅性は `assertNever` で担保。

## Guide の構造

```ts
type Guide = {
  el: HTMLElement
  axis: 'h' | 'v'   // 'h' = 横線(y固定), 'v' = 縦線(x固定)
  pos: number       // ドキュメント座標 (h なら pageY, v なら pageX)
  isCenter: boolean // 中心十字なら true（pair なし）
  pair?: Guide      // 対称ペアへの相互参照
}
```

`pair` を相互に張ることで対称ペアを表現する。中心十字 (`isCenter: true`) は `pair === undefined`（単独でドラッグ可能）。

## オーバーレイのサイズと座標系

- `.ag-root` は `position: absolute; top:0; left:0;` で documentElement の直下に配置
- 内部の補助線も `position: absolute` で **ドキュメント座標** (`pageX` / `pageY` ＝ `clientX + scrollX`) で配置
- `ResizeObserver` で `documentElement` と `body` を監視し、コンテンツ高さが変わったら `sizeRootToDocument` で root を再サイズ
- スクロールしても補助線は document に固定されているので追従処理は不要

## 要素ピッキングの肝

`document.elementsFromPoint(clientX, clientY)` を使うが、オーバーレイ自身がヒットすると元のページ要素を取れない。これを回避するため `elementAtPointIgnoringOverlay`:

1. `state.root.style.pointerEvents = 'none'` に一時的に切り替え
2. `elementsFromPoint` で取得
3. pointerEvents を元に戻す
4. 取得スタックから overlay 内要素を除外して最初の HTMLElement を返す

ハイライトは要素 `getBoundingClientRect()` + `window.scrollX/scrollY` でドキュメント座標に変換して配置する。

## 線対称の計算

クリックされた線の axis が `v`（縦線）なら、新規追加するのは axis `h`（横線）。逆も同様。これらの判定と計算はすべて `geometry.ts` に純粋関数として切り出してある:

- 直交軸: `orthogonal(axis)`
- ある点の axis 方向の座標: `coordOnAxis(newAxis, clickPoint)`
- 中心からの点対称: `mirrorPosition(center, pos)` ＝ `2 * center - pos`

ドラッグ時もペアの位置は同じ `mirrorPosition` で再計算する。

## クリック判定の境界

- `onGuideMouseDown`: `DragState` を作成し `mousemove` / `mouseup` を `capture` で監視開始
- `onDragMove`: `Math.hypot(dx, dy) < DRAG_THRESHOLD (=4)` の間は `moved=false` のまま。閾値を超えた瞬間 `moved=true` に
- `onDragEnd`: `moved` が `false` なら `onGuideClick(e, guide)` を呼ぶ。`true` ならドラッグ完了として位置を確定するだけ

## 拡張ロード方式

`manifest.json` の `content_scripts` で `<all_urls>` に `document_idle` で常駐注入している。これにより background からの `sendMessage` がすぐ届く。

より控えめにしたい場合は `content_scripts` を消して `chrome.scripting.executeScript` で都度注入する方式に変更できる（permissions に `scripting` を追加要）。Alignment Inspector がこの方式。

## CSS の作り

補助線本体は太さ 1px だがクリック判定領域を取りやすくするため、ガイド DOM は `9px` 幅の透明バンドにし、内部に linear-gradient で 1px の色帯を描いている (`background: linear-gradient(to right, transparent 4px, color 4px, color 5px, transparent 5px)`)。

中心十字・通常線・対称線でクラスを切り替え (`ag-guide-center`, `ag-guide-mirror`)、CSS のセレクタで色を切り替える。

## 既知の改善余地

- iframe 内対応: `all_frames: true` を付けた上でフレーム間の座標変換が必要
- 補助線の個別削除（現状は ESC で全消去のみ）
- 中心要素の再選択モード（現状は終了→再起動が必要）
- 値ラベル: 中心からの距離を補助線の脇に px 表示すると判別が容易
- 中心十字 (`isCenter: true`) のドラッグは現状単独で動くが、「中心がズレる＝以後の対称計算もズレる」ので意図的にロックする選択肢もある
