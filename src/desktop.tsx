import React from 'react';
import { createRoot } from 'react-dom/client';
import { GanttChart } from './components/GanttChart';
import { PluginConfig } from './types';

/**
 * プラグイン一覧画面のエントリーポイント
 *
 * このファイルはkintoneのレコード一覧画面で実行されます。
 * manifest.jsonの desktop.js で指定されたファイルです。
 *
 * 処理フロー：
 * 1. プラグインIDとプラグイン設定を取得
 * 2. 設定の妥当性をチェック（必須項目が設定されているか）
 * 3. 一覧画面の表示イベントにハンドラを登録
 * 4. イベントハンドラ内でガントチャートをDOMに挿入
 * 5. Reactコンポーネントをマウント
 *
 * 注意事項：
 * - このファイルは一般ユーザーがアクセスする一覧画面で実行されます
 * - エラーが発生しても、できるだけ通常のkintone画面は表示されるようにします
 * - プラグインIDは kintone が自動的に window.kintone.$PLUGIN_ID に設定します
 */
(() => {
  'use strict';

  /**
   * プラグインIDの取得
   *
   * kintoneは一覧画面を開くと、自動的に window.kintone.$PLUGIN_ID に
   * プラグインIDを設定します。このIDはプラグイン設定の読み込みに使用されます。
   */
  const PLUGIN_ID = window.kintone.$PLUGIN_ID;

  // プラグインIDが取得できない場合は処理を中断
  // これは通常発生しないはずですが、万が一のための安全策
  if (!PLUGIN_ID) {
    console.error('[kintone-rc-gantt] プラグインIDが取得できませんでした。kintone環境で実行してください。');
    return;
  }

  /**
   * プラグイン設定の取得と検証
   *
   * プラグイン設定画面で保存された設定を読み込みます。
   * 必須項目（タスク名、開始日、終了日フィールド）が設定されていない場合は
   * ガントチャートを表示せず、通常のkintone一覧画面のみを表示します。
   */
  const config = window.kintone.plugin.app.getConfig(PLUGIN_ID) as PluginConfig;

  // 設定が完了していない場合は何もしない
  // ユーザーには通常のkintone一覧画面が表示されます
  if (!config || !config.taskNameField || !config.startDateField || !config.endDateField) {
    // 設定未完了はエラーではないので、console.errorではなくconsole.warnを使用
    // これにより、管理者が気づきやすくなります
    console.warn('[kintone-rc-gantt] プラグインの設定が完了していません。管理画面から設定を行ってください。');
    return;
  }

  /**
   * 一覧画面表示イベントのハンドラ登録
   *
   * 'app.record.index.show' イベントは一覧画面が表示されるたびに発生します。
   * このイベントハンドラ内でガントチャートをDOMに挿入します。
   *
   * イベント発生タイミング：
   * - 一覧画面を初めて開いたとき
   * - 絞り込み条件を変更したとき
   * - ページネーションで別のページに移動したとき
   * - ソート条件を変更したとき
   */
  window.kintone.events.on('app.record.index.show', (event) => {
    /**
     * 既存のガントチャートコンテナを削除
     *
     * 絞り込み条件の変更などでイベントが複数回発生する場合に、
     * ガントチャートが重複して表示されるのを防ぎます。
     */
    const existingContainer = document.getElementById('gantt-chart-wrapper');
    if (existingContainer) {
      existingContainer.remove();
    }

    /**
     * ガントチャート用のコンテナ要素を作成
     *
     * このdiv要素にReactコンポーネントをマウントします。
     * IDを設定することで、次回のイベント発生時に削除できるようにします。
     */
    const container = document.createElement('div');
    container.id = 'gantt-chart-wrapper';

    /**
     * 一覧テーブルの上部にガントチャートを挿入
     *
     * kintoneの一覧画面には以下のCSSクラスが付いた要素があります：
     * - .recordlist-gaia: 新しいUIの一覧テーブル
     * - .recordlist: 古いUIの一覧テーブル
     *
     * 両方に対応するため、querySelector で最初に見つかった要素を使用します。
     */
    const recordListTable = document.querySelector('.recordlist-gaia') || document.querySelector('.recordlist');

    if (recordListTable && recordListTable.parentElement) {
      // 一覧テーブルの直前（上部）にガントチャートを挿入
      recordListTable.parentElement.insertBefore(container, recordListTable);
    } else {
      // 一覧テーブルが見つからない場合はエラーログを出力して中断
      // kintoneのDOM構造が変更された場合に発生する可能性があります
      console.error('[kintone-rc-gantt] 一覧テーブル要素が見つかりませんでした。kintoneのバージョンを確認してください。');
      return event; // イベントオブジェクトをそのまま返して、kintoneの処理を継続
    }

    /**
     * アプリIDとクエリの取得
     *
     * - appId: 現在表示しているアプリの識別子
     * - query: 一覧画面の絞り込み条件、ソート順、ページネーション情報
     *
     * queryの例: "status = '進行中' order by 開始日 asc limit 100 offset 0"
     */
    const appId = window.kintone.app.getId();
    const query = window.kintone.app.getQuery() || '';

    // アプリIDが取得できない場合は処理を中断
    // これは通常発生しないはずですが、万が一のための安全策
    if (!appId) {
      console.error('[kintone-rc-gantt] アプリIDが取得できませんでした。');
      return event; // イベントオブジェクトをそのまま返して、kintoneの処理を継続
    }

    /**
     * Reactコンポーネントのマウント
     *
     * React 18の新しいAPI createRoot を使用しています。
     * StrictModeを有効にすることで、開発時に潜在的な問題を検出できます。
     *
     * GanttChartコンポーネントに渡すプロパティ：
     * - config: プラグイン設定（フィールドマッピング、オプション）
     * - appId: アプリID
     * - query: 一覧画面のクエリ条件
     */
    const root = createRoot(container);
    root.render(
      <React.StrictMode>
        <GanttChart config={config} appId={appId} query={query} />
      </React.StrictMode>
    );

    // イベントオブジェクトをそのまま返して、kintoneの通常処理を継続
    // 他のプラグインやカスタマイズもこのイベントを使用している可能性があるため
    return event;
  });
})();
