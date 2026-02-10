import { KintoneRecord, GanttTask, PluginConfig } from '../types';

/**
 * 日付文字列をYYYY-MM-DD形式に変換する
 *
 * この関数はkintoneから取得した日付データを、rc-ganttライブラリが要求する
 * YYYY-MM-DD形式の文字列に統一的に変換します。
 *
 * @param dateValue 日付の値（文字列、数値、またはnull）
 *                  - kintoneのDATEフィールド: "YYYY-MM-DD" 形式
 *                  - kintoneのDATETIMEフィールド: "YYYY-MM-DDTHH:mm:ssZ" 形式
 *                  - その他の形式も Date オブジェクトでパース可能であれば変換
 * @returns YYYY-MM-DD形式の日付文字列
 *          - 値がnullまたは空文字列の場合: 今日の日付を返す
 *          - パースに失敗した場合: 今日の日付を返す
 */
function formatDate(dateValue: string | number | null): string {
  // 値が存在しない場合は今日の日付を使用
  if (!dateValue) {
    return new Date().toISOString().split('T')[0];
  }

  const dateStr = String(dateValue);

  // すでにYYYY-MM-DD形式またはYYYY-MM-DDTHH:mm:ssZ形式の場合
  // T以降の時刻部分を削除してYYYY-MM-DDのみを返す
  if (/^\d{4}-\d{2}-\d{2}/.test(dateStr)) {
    return dateStr.split('T')[0];
  }

  // その他の形式の場合、Date型に変換してフォーマット
  const date = new Date(dateStr);
  if (!isNaN(date.getTime())) {
    return date.toISOString().split('T')[0];
  }

  // フォーマットできない場合は今日の日付を返す
  // これにより、無効な日付データによるエラーを防ぐ
  return new Date().toISOString().split('T')[0];
}

/**
 * kintoneレコードをガントチャート用のタスクデータに変換する
 *
 * この関数は以下の処理を行います：
 * 1. kintone REST APIから取得したレコード配列を受け取る
 * 2. プラグイン設定に基づいて各レコードから必要なフィールドを抽出
 * 3. rc-ganttライブラリが要求するGanttTask形式に変換
 * 4. 親タスクIDフィールドが設定されている場合、階層構造を構築
 *
 * @param records kintoneレコードの配列
 * @param config プラグイン設定（どのフィールドを使用するかの情報を含む）
 * @returns ガントチャート用のタスクデータの配列
 *          - parentTaskFieldが設定されている場合: 階層構造のタスク配列
 *          - parentTaskFieldが設定されていない場合: フラットなタスク配列
 */
export function convertRecordsToGanttData(
  records: KintoneRecord[],
  config: PluginConfig
): GanttTask[] {
  const { taskNameField, startDateField, endDateField, parentTaskField } = config;

  // レコードをGanttTask形式に変換
  const tasks: GanttTask[] = records.map((record) => {
    // タスク名の取得（フィールドが存在しない場合は「未設定」を使用）
    const taskName = record[taskNameField]?.value || '未設定';

    // 開始日と終了日をYYYY-MM-DD形式に変換
    const startDate = formatDate(record[startDateField]?.value || null);
    const endDate = formatDate(record[endDateField]?.value || null);

    // レコード番号を取得（レコード更新時に使用）
    const recordId = record.$id?.value || '';

    // 親タスクIDを取得（親子関係を使用する場合のみ）
    const parentId = parentTaskField ? record[parentTaskField]?.value : null;

    return {
      name: String(taskName), // 数値型の場合も文字列に変換
      startDate,
      endDate,
      collapsed: false, // デフォルトでは子タスクを展開表示
      _recordId: recordId, // kintoneレコード番号（内部使用）
      _parentId: parentId, // 親タスクのレコード番号（内部使用）
      children: [] // 子タスク配列（階層構築時に追加される）
    };
  });

  // 親子関係がある場合は階層構造を構築
  if (parentTaskField) {
    return buildHierarchy(tasks);
  }

  // 親子関係がない場合はフラットな配列をそのまま返す
  return tasks;
}

/**
 * フラットなタスク配列から階層構造を構築する
 *
 * この関数は以下のアルゴリズムで階層構造を構築します：
 * 1. すべてのタスクをレコードIDをキーとするMapに格納（高速検索のため）
 * 2. 各タスクについて、親タスクIDが設定されているかチェック
 * 3. 親タスクが存在する場合、親タスクのchildrenに追加
 * 4. 親タスクが存在しない場合、またはIDが未設定の場合はルートタスクとして扱う
 *
 * 注意事項：
 * - 循環参照（A→B→A）は検出しません。データの整合性はユーザーが保証する必要があります
 * - 親タスクが存在しないIDが指定された場合、そのタスクはルートタスクとして扱われます
 *
 * @param tasks フラットなタスク配列（_parentIdプロパティを持つ）
 * @returns 階層構造のタスク配列（ルートタスクのみを含む）
 */
function buildHierarchy(tasks: GanttTask[]): GanttTask[] {
  // レコードIDをキーとしてタスクを管理するMap
  // O(1)でタスクを検索できるため、大量のレコードでも高速に処理できる
  const taskMap = new Map<string, GanttTask>();

  // ルートタスク（親を持たないタスク）を格納する配列
  const rootTasks: GanttTask[] = [];

  // フェーズ1: すべてのタスクをMapに格納
  // childrenを空配列で初期化して、後から子タスクを追加できるようにする
  tasks.forEach((task) => {
    if (task._recordId) {
      taskMap.set(task._recordId, { ...task, children: [] });
    }
  });

  // フェーズ2: 親子関係を構築
  tasks.forEach((task) => {
    // 現在のタスクをMapから取得
    const currentTask = taskMap.get(task._recordId || '');
    if (!currentTask) return; // タスクが見つからない場合はスキップ

    if (task._parentId) {
      // 親タスクIDが設定されている場合、親タスクを検索
      const parentTask = taskMap.get(String(task._parentId));

      if (parentTask) {
        // 親タスクが存在する場合、その子タスクとして追加
        if (!parentTask.children) {
          parentTask.children = [];
        }
        parentTask.children.push(currentTask);
      } else {
        // 親タスクが見つからない場合はルートタスクとして扱う
        // これは親タスクIDが削除されたレコードを指している場合などに発生
        rootTasks.push(currentTask);
      }
    } else {
      // 親タスクIDが指定されていない場合はルートタスク
      rootTasks.push(currentTask);
    }
  });

  return rootTasks;
}
