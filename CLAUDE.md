# Katayori Checker

DOM 要素を選択し、その中心を基準とする十字＋クリック分岐＋線対称ペアで「片寄り（中央配置のズレ）」を視覚的に確認する Chrome 拡張 (Manifest V3)。

このリポジトリは `~/dev/chrome-extensions/` にある複数拡張のうちの 1 つで、それぞれが独立したワークスペースとして動く。このディレクトリ単独で `claude` を起動して開発する想定。

## まず読む

- 機能仕様 → `docs/spec.md`
- アーキテクチャ → `docs/design.md`

要件・操作・色分け・状態遷移は `docs/spec.md`、コードレベルの設計（state 構造、対称計算、クリック判定の境界、CSS の作り方）は `docs/design.md` に書いてある。コードを触る前に該当箇所を確認すること。

## 開発コマンド

このディレクトリで:

| コマンド | 内容 |
|---|---|
| `pnpm install` | 依存インストール |
| `pnpm build` | `tsc --noEmit && vite build`。`dist/` に成果物 |
| `pnpm dev` | Vite + `@crxjs/vite-plugin` の HMR (port 5174) |
| `pnpm typecheck` | 型検査のみ |
| `pnpm lint` | Biome（formatter + linter）|
| `pnpm format` | Biome による自動修正（formatter + safe lint fixes）|
| `pnpm test` | vitest（`src/*.test.ts`）|
| `pnpm test:watch` | vitest watch モード |

`pnpm install` 時に lefthook が pre-commit フックを仕込む。コミット時に biome / typecheck / vitest が並列で走る。GitHub Actions でも push / PR 毎に同じチェック + build が走る (`.github/workflows/ci.yml`)。

## ロード手順

1. `pnpm build`
2. `chrome://extensions` でデベロッパーモード ON
3. 「パッケージ化されていない拡張機能を読み込む」で `dist/` を選択
4. 既にロード済みなら該当拡張の「再読み込み」ボタンで反映

## ファイル構成

```
src/
├── background.ts        # アイコンクリックで content に toggle メッセージを送るだけ
├── content.ts           # UI 層（state 遷移・DOM・イベント）
├── content.css          # 補助線・ハイライト・バナーのスタイル
├── geometry.ts          # 軸・座標・対称計算の純粋関数
└── geometry.test.ts     # geometry.ts の vitest テスト
manifest.config.ts       # MV3 manifest を typed に定義
vite.config.ts
biome.json               # フォーマッタ・リンタ設定
docs/
├── spec.md              # 機能仕様
└── design.md            # アーキテクチャ
dist/                    # ビルド成果物（Chrome に読み込ませる）
```

## 技術スタック

- TypeScript (strict, noUnused系も有効)
- Vite + `@crxjs/vite-plugin`
- pnpm (Node 24+)
- Manifest V3、popup なし、background は service worker
- `chrome.storage` 等のデータ永続化は使わない

## コーディングの方針

- `content.ts` の状態は `state.current: AppState`（discriminated union）に集約。新しいモードは tag バリアントを増やす。フィールドを散らさない
- 純粋関数は `geometry.ts` に置く。content.ts は adapter 層に徹する
- 座標は **ドキュメント座標** で統一 (`pageX`/`pageY` ＝ `clientX + scrollX` / `clientY + scrollY`)。viewport 座標 (`clientX/clientY`) で持ち回ると、スクロールが絡んだ瞬間にバグる
- 要素のヒットテストは必ず `elementAtPointIgnoringOverlay` を経由する（オーバーレイ自身を pointer-events 切り替えで弾くテクニック。理由は `docs/design.md` 参照）
- フォーマッタは Biome（2-space, single quote, no semicolon）。コミット前に `pnpm format` を流す
- TypeScript は strict モード前提。`any` 禁止、未使用変数禁止。`~/.claude/rules/typescript.md` の FP × DOP TypeScript ルールに従う

## やらないこと / 既知の制約

- iframe 内要素は対象外（`manifest.config.ts` で `all_frames: false`）
- `chrome://`, Chrome Web Store, PDF ビューア等では Chrome の仕様で動かない
- データ永続化は不要要件。`chrome.storage` 系は追加しない

## 改善候補（todo）

優先度順ではない。やる前に必ずユーザーと方針合意すること。

- 中心からの距離を px 値で線の脇に表示
- 補助線の個別削除（右クリック等）
- 中心要素の再選択モード（現状は ESC → 再起動が必要）
- iframe 対応
- 中心十字のドラッグロック（現状は単独で動く。中心ズレ後は対称計算もズレる）

## テスト

- `src/geometry.ts` の純粋関数を vitest で網羅（`src/geometry.test.ts`）
- DOM 層・state 層は手動確認（Chrome に dist を読み込ませる）
- 新しいロジックを足すときも同じ方針: 計算は `geometry.ts` に切り出してテストし、DOM だけ `content.ts` に残す。`chrome.*` API は `vi.stubGlobal` でモック

## Tips

- 実装中の確認は `pnpm build` →  `chrome://extensions` の「再読み込み」アイコンが速い
- `pnpm dev` で HMR は使えるが、manifest や background を触ったときは Chrome 側での再読み込みが必要
- ビルド後の `dist/manifest.json` を見て、意図した permissions / matches になっているか確認する習慣
- 兄弟拡張に `page-diff-overlay` がある（`../page-diff-overlay/`）。Vite の dev port は重複しないようこちらは `5174` を使用

## 関連リンク

- Alignment Inspector — 似たカテゴリの既存拡張。差分は「対称線ペアの自動生成」と「要素中心を選択する」点。実装方式 (`scripting` + `activeTab` での都度注入) は参考になる
  - https://github.com/engin-can/alignment-inspector
