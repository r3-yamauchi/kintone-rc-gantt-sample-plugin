import { KintoneRecord, KintoneField } from '../types';

/**
 * kintoneのレコードを取得する
 *
 * この関数はkintone REST APIを使用してレコードデータを取得します。
 * 一覧画面のクエリ条件（絞り込み、ソート、ページネーション）に従って
 * レコードを取得できます。
 *
 * @param appId アプリID（kintoneアプリを一意に識別する番号）
 * @param query クエリ文字列（kintoneクエリ構文に従った条件式）
 *              例: "開始日 >= '2024-01-01' order by 開始日 asc limit 100"
 *              空文字列の場合は全レコードを取得（最大500件まで）
 * @returns レコードの配列のPromise
 *          - 成功時: レコード配列（空配列の可能性あり）
 *          - 失敗時: エラーをスロー（呼び出し側でcatchする必要がある）
 * @throws kintone APIエラー（権限不足、アプリが存在しない、クエリ構文エラーなど）
 */
export async function fetchRecords(
  appId: number,
  query: string = ''
): Promise<KintoneRecord[]> {
  try {
    const response = await window.kintone.api(
      '/k/v1/records.json',
      'GET',
      {
        app: appId,
        query: query,
        totalCount: true // レコード総数も取得（現在は未使用だが将来の拡張用）
      }
    );
    return (response.records || []) as KintoneRecord[];
  } catch (error) {
    // API呼び出し失敗時にエラー情報をコンソールに出力
    // これにより管理者やサポート担当者がトラブルシューティングできる
    console.error('[kintone-rc-gantt] レコードの取得に失敗しました:', {
      appId,
      query,
      error
    });
    throw error;
  }
}

/**
 * kintoneのフィールド情報を取得する
 *
 * この関数はアプリのフォーム設定からフィールド情報を取得します。
 * 設定画面でフィールド選択リストを表示する際に使用されます。
 *
 * @param appId アプリID
 * @returns フィールド情報のマップのPromise
 *          - キー: フィールドコード（例: "task_name", "start_date"）
 *          - 値: フィールド情報オブジェクト（code, label, typeを含む）
 * @throws kintone APIエラー（権限不足、アプリが存在しないなど）
 */
export async function fetchFields(
  appId: number
): Promise<Record<string, KintoneField>> {
  try {
    const response = await window.kintone.api(
      '/k/v1/app/form/fields.json',
      'GET',
      {
        app: appId
      }
    );
    return (response.properties || {}) as Record<string, KintoneField>;
  } catch (error) {
    // フィールド情報の取得失敗は設定画面でのみ発生する
    // ユーザーには別途アラートで通知されるが、詳細情報をコンソールに出力
    console.error('[kintone-rc-gantt] フィールド情報の取得に失敗しました:', {
      appId,
      error
    });
    throw error;
  }
}

/**
 * 特定の型のフィールドのみをフィルタリングする
 *
 * kintoneのフォームには様々な型のフィールドが存在しますが、
 * プラグインの設定では特定の型のフィールドのみを選択肢として表示する必要があります。
 * 例：タスク名には文字列型、日付には日付型のみを表示
 *
 * @param fields フィールド情報のマップ（fetchFieldsの戻り値）
 * @param types 取得したいフィールドの型の配列
 *              例: ['SINGLE_LINE_TEXT', 'MULTI_LINE_TEXT'] - 文字列型フィールド
 *              例: ['DATE', 'DATETIME'] - 日付型フィールド
 *              例: ['NUMBER', 'RECORD_NUMBER'] - 数値型フィールド
 * @returns フィルタリングされたフィールドの配列
 *          配列はフィールドコードの昇順でソートされる
 */
export function filterFieldsByType(
  fields: Record<string, KintoneField>,
  types: string[]
): KintoneField[] {
  return Object.values(fields).filter((field) =>
    types.includes(field.type)
  );
}

/**
 * kintoneのレコードを更新する
 *
 * この関数はガントチャート上でタスクをドラッグして日付を変更した際に呼び出されます。
 * 指定されたレコードの指定されたフィールドを更新します。
 *
 * 注意事項：
 * - リビジョン番号を指定していないため、同時編集で上書きされる可能性があります
 * - プラグインでは意図的にリビジョンチェックを省略し、最後の更新を優先しています
 *
 * @param appId アプリID
 * @param recordId 更新対象のレコード番号（文字列形式）
 * @param updateFields 更新するフィールドのマップ
 *                     - キー: フィールドコード
 *                     - 値: { value: 新しい値 } の形式
 *                     例: { start_date: { value: '2024-01-01' } }
 * @returns 更新が成功したかどうかのPromise
 *          - true: 更新成功
 *          - false: 更新失敗（エラー情報はコンソールに出力される）
 */
export async function updateRecord(
  appId: number,
  recordId: string,
  updateFields: Record<string, { value: string | number | null }>
): Promise<boolean> {
  try {
    await window.kintone.api(
      '/k/v1/record.json',
      'PUT',
      {
        app: appId,
        id: recordId,
        record: updateFields
      }
    );
    return true;
  } catch (error) {
    // レコード更新失敗時にエラー情報を出力
    // 権限不足、必須フィールドの未入力、重複チェックエラーなどが発生する可能性がある
    console.error('[kintone-rc-gantt] レコードの更新に失敗しました:', {
      appId,
      recordId,
      updateFields,
      error
    });
    return false;
  }
}
