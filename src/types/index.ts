/**
 * プラグイン設定の型定義
 * kintoneプラグインの設定画面で保存されるデータの型を定義
 */
export interface PluginConfig {
  /**
   * タスク名を表示するフィールドのフィールドコード
   * 文字列型（SINGLE_LINE_TEXT, MULTI_LINE_TEXT, RICH_TEXT）のフィールドを指定
   */
  taskNameField: string;

  /**
   * タスクの開始日を示すフィールドのフィールドコード
   * 日付型（DATE, DATETIME）のフィールドを指定
   */
  startDateField: string;

  /**
   * タスクの終了日を示すフィールドのフィールドコード
   * 日付型（DATE, DATETIME）のフィールドを指定
   */
  endDateField: string;

  /**
   * 親タスクのレコード番号を格納するフィールドのフィールドコード（オプション）
   * 数値型（NUMBER, RECORD_NUMBER）のフィールドを指定
   * 階層構造を使用しない場合は空文字列または未定義
   */
  parentTaskField?: string;

  /**
   * ガントチャート上でのドラッグによるレコード更新を許可するかどうか
   * 'true' = 許可、'false' = 不許可
   * kintoneの設定は文字列として保存されるため、boolean型ではなくstring型を使用
   */
  enableDragEdit?: string;

  /**
   * 週末（土日）と祝日の背景の濃さ
   * 0.5から1.0の範囲の数値を文字列として格納
   * 0.5 = 50%（薄い）、1.0 = 100%（濃い）
   */
  weekendOpacity?: string;

  /**
   * 日本の祝日を休日として表示するかどうか
   * 'true' = 表示、'false' = 非表示
   * 'true'の場合、holidays-jp.github.ioのAPIから祝日データを取得
   */
  enableHolidays?: string;

  /**
   * ガントチャートのバー上部に表示する情報の種類
   * 'none' = 何も表示しない
   * 'calendar' = バー上部に暦日数を表示
   * 'working' = バー上部に稼働日数を表示
   * 'startDate' = 開始日を表示（M/D(曜日)形式）
   * 'taskName' = タスク名を表示
   */
  showWorkingDays?: string;

  /**
   * ガントチャートのバー左側に表示する情報
   * 'none' = 何も表示しない
   * 'startDate' = 開始日を表示（M/D(曜日)形式）
   * 'taskName' = タスク名を表示
   */
  barLeftDisplay?: string;

  /**
   * ガントチャートのバー右側に表示する情報
   * 'none' = 何も表示しない
   * 'endDate' = 終了日を表示（M/D(曜日)形式）
   * 'taskName' = タスク名を表示
   * 'calendarDays' = 暦日数を表示
   * 'workingDays' = 稼働日数を表示
   */
  barRightDisplay?: string;
}

/**
 * kintoneレコードの型定義
 * kintone REST APIから返されるレコードデータの型
 */
export interface KintoneRecord {
  /**
   * レコード番号（kintoneが自動付与する一意の識別子）
   */
  $id: { value: string };

  /**
   * その他のフィールド
   * フィールドコードをキーとして、値オブジェクトを格納
   * 値は文字列、数値、またはnullのいずれか
   */
  [key: string]: {
    value: string | number | null;
  };
}

/**
 * ガントチャート用のタスクデータの型定義
 * rc-ganttライブラリが受け付ける形式に準拠
 */
export interface GanttTask {
  /**
   * タスク名（ガントチャートの左側テーブルに表示される）
   */
  name: string;

  /**
   * タスクの開始日（YYYY-MM-DD形式の文字列）
   */
  startDate: string;

  /**
   * タスクの終了日（YYYY-MM-DD形式の文字列）
   */
  endDate: string;

  /**
   * 階層構造において、このタスクの子タスクを折りたたむかどうか
   * true = 折りたたむ、false = 展開
   */
  collapsed?: boolean;

  /**
   * 子タスクの配列（階層構造を表現）
   * 親子関係がない場合は空配列または未定義
   */
  children?: GanttTask[];

  /**
   * kintoneのレコード番号（内部処理用）
   * レコード更新時にこの値を使用してkintone APIを呼び出す
   * アンダースコアプレフィックスは内部プロパティを示す
   */
  _recordId?: string;

  /**
   * 親タスクのレコード番号（内部処理用）
   * 階層構造を構築する際に使用
   * ルートタスク（最上位のタスク）の場合は未定義またはnull
   */
  _parentId?: string | number | null;
}

/**
 * kintoneフィールド情報の型定義
 * kintone REST APIのフィールド取得エンドポイントから返されるデータの型
 */
export interface KintoneField {
  /**
   * フィールドコード（フィールドを一意に識別する文字列）
   */
  code: string;

  /**
   * フィールドラベル（画面に表示されるフィールド名）
   */
  label: string;

  /**
   * フィールドタイプ
   * 例: 'SINGLE_LINE_TEXT', 'DATE', 'NUMBER', 'RECORD_NUMBER' など
   */
  type: string;
}

/**
 * kintoneグローバルオブジェクトの型拡張
 * ブラウザのwindowオブジェクトにkintone APIの型情報を追加
 * これによりTypeScriptの型チェックとコード補完が有効になる
 */
declare global {
  interface Window {
    kintone: {
      /**
       * プラグイン関連のAPI
       */
      plugin: {
        /**
         * アプリ設定関連のAPI
         */
        app: {
          /**
           * プラグイン設定を取得
           * @param pluginId プラグインID
           * @returns プラグイン設定オブジェクト
           */
          getConfig: (pluginId: string) => PluginConfig;

          /**
           * プラグイン設定を保存
           * @param config 保存する設定オブジェクト
           * @param callback 保存完了後のコールバック関数
           */
          setConfig: (config: PluginConfig, callback?: () => void) => void;
        };

        /**
         * プラグインIDを取得（設定画面でのみ使用可能）
         * @returns プラグインID
         */
        getId?: () => string;
      };

      /**
       * アプリ情報関連のAPI
       */
      app: {
        /**
         * 現在のアプリIDを取得
         * @returns アプリID（取得できない場合はnull）
         */
        getId: () => number | null;

        /**
         * 一覧画面の絞り込み条件を取得（where句のみ）
         * @returns クエリ文字列
         */
        getQueryCondition: () => string;

        /**
         * 一覧画面の完全なクエリを取得（order by, limit, offsetを含む）
         * @returns クエリ文字列
         */
        getQuery: () => string;
      };

      /**
       * kintone REST APIを呼び出す
       * @param url APIエンドポイントのURL
       * @param method HTTPメソッド（GET, POST, PUT, DELETE など）
       * @param params リクエストパラメータ
       * @returns レスポンスデータのPromise
       */
      api: (
        url: string,
        method: string,
        params: Record<string, unknown>
      ) => Promise<{
        records?: KintoneRecord[];
        properties?: Record<string, KintoneField>;
        [key: string]: unknown;
      }>;

      /**
       * kintoneイベント関連のAPI
       */
      events: {
        /**
         * イベントハンドラを登録
         * @param events イベント名または配列
         * @param handler イベントハンドラ関数
         */
        on: (
          events: string | string[],
          handler: (event: { type: string }) => { type: string }
        ) => void;
      };

      /**
       * プラグインID（プラグイン実行時に自動設定される）
       * 一覧画面や詳細画面で使用可能
       */
      $PLUGIN_ID?: string;
    };
  }
}

export {};
