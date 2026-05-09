import { defineManifest } from '@crxjs/vite-plugin'
import packageJson from './package.json' with { type: 'json' }

const { version } = packageJson

export default defineManifest({
  manifest_version: 3,
  name: 'Katayori Checker',
  description: '要素中心の十字＋クリック分岐＋対称線で片寄りを確認',
  version,
  action: {
    default_title: 'Katayori Checker: クリックで起動 / もう一度クリックで終了',
  },
  background: {
    service_worker: 'src/background.ts',
    type: 'module',
  },
  content_scripts: [
    {
      js: ['src/content.ts'],
      css: ['src/content.css'],
      matches: ['<all_urls>'],
      run_at: 'document_idle',
      all_frames: false,
    },
  ],
  permissions: ['activeTab', 'tabs'],
})
