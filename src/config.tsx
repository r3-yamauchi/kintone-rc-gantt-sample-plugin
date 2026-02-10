import React from 'react';
import { createRoot } from 'react-dom/client';
import { Config } from './components/Config';

/**
 * プラグイン設定画面のエントリーポイント
 *
 * このファイルはkintoneのプラグイン設定画面で実行されます。
 * manifest.jsonの config.js で指定されたファイルです。
 *
 * 処理フロー：
 * 1. kintoneからプラグインIDを取得
 * 2. DOMからReactマウントポイントを取得
 * 3. React 18のcreateRootを使用してConfigコンポーネントをマウント
 *
 * 注意事項：
 * - このファイルは kintone の管理画面（設定画面）でのみ実行されます
 * - 一般ユーザーの画面では実行されません
 * - プラグインIDは kintone が自動的に window.kintone.$PLUGIN_ID に設定します
 */
(() => {
  'use strict';

  /**
   * プラグインIDの取得
   *
   * kintoneは設定画面を開くと、自動的に window.kintone.$PLUGIN_ID に
   * プラグインIDを設定します。このIDは設定の保存・読み込みに使用されます。
   */
  const PLUGIN_ID = window.kintone.$PLUGIN_ID;

  // プラグインIDが取得できない場合は処理を中断
  // これは通常発生しないはずですが、万が一のための安全策
  if (!PLUGIN_ID) {
    console.error('[kintone-rc-gantt] プラグインIDが取得できませんでした。kintone環境で実行してください。');
    return;
  }

  /**
   * Reactマウントポイントの取得
   *
   * config.html で定義されている <div id="gantt-config-root"> を取得します。
   * このdiv要素にReactコンポーネントをマウントします。
   */
  const container = document.getElementById('gantt-config-root');

  // コンテナが見つからない場合は処理を中断
  // これはconfig.htmlの構造が正しくない場合に発生します
  if (!container) {
    console.error('[kintone-rc-gantt] 設定画面のコンテナ要素が見つかりませんでした。HTMLファイルを確認してください。');
    return;
  }

  /**
   * Reactコンポーネントのマウント
   *
   * React 18の新しいAPI createRoot を使用しています。
   * StrictModeを有効にすることで、開発時に潜在的な問題を検出できます。
   *
   * StrictModeの効果（開発時のみ）：
   * - コンポーネントの二重レンダリングによる副作用の検出
   * - 非推奨APIの使用に対する警告
   * - 予期しない副作用の検出
   */
  const root = createRoot(container);
  root.render(
    <React.StrictMode>
      <Config pluginId={PLUGIN_ID} />
    </React.StrictMode>
  );
})();
