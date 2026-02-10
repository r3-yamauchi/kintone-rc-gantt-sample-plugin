import React, { useEffect, useState } from 'react';
import RcGantt from 'rc-gantt';
import { GanttTask, PluginConfig } from '../types';
import { fetchRecords, updateRecord } from '../utils/kintoneApi';
import { convertRecordsToGanttData } from '../utils/dataConverter';
import { jaJP } from '../locales/ja-JP';

/**
 * ガントチャートコンポーネントのプロパティ
 */
interface GanttChartProps {
  /** プラグイン設定（フィールドマッピングとオプション） */
  config: PluginConfig;
  /** kintoneアプリID */
  appId: number;
  /** 一覧画面のクエリ文字列（絞り込み条件、ソート、ページネーション） */
  query: string;
}

/**
 * ガントチャートコンポーネント
 *
 * このコンポーネントはkintoneのレコード一覧画面にガントチャートを表示します。
 * 主な機能：
 * 1. kintone APIからレコードデータを取得
 * 2. レコードをガントチャート形式に変換
 * 3. rc-ganttライブラリを使用してガントチャートを描画
 * 4. ドラッグ&ドロップでタスクの日付を変更（オプション）
 * 5. 土日と祝日を休日として表示（オプション）
 * 6. 休日の背景の濃さを調整（オプション）
 *
 * データフロー：
 * kintoneレコード → convertRecordsToGanttData → GanttTask[] → rc-gantt
 */
export const GanttChart: React.FC<GanttChartProps> = ({ config, appId, query }) => {
  // ガントチャートに表示するタスクデータ
  const [ganttData, setGanttData] = useState<GanttTask[]>([]);

  // データ読み込み中フラグ
  const [loading, setLoading] = useState<boolean>(true);

  // エラーメッセージ（ユーザーに表示）
  const [error, setError] = useState<string | null>(null);

  // 日本の祝日データ（YYYY-MM-DD形式の文字列のセット）
  const [holidays, setHolidays] = useState<Set<string>>(new Set());

  /**
   * 祝日データを外部APIから取得する
   *
   * holidays-jp.github.ioのAPIから前年、今年、来年の祝日データを取得します。
   * これにより、年をまたぐタスクでも正確に祝日を表示できます。
   *
   * 注意事項：
   * - 外部APIへの依存があるため、ネットワークエラーの可能性があります
   * - 個別の年のデータ取得が失敗しても、全体としては続行します
   * - 設定でenableHolidaysが'true'の場合のみ実行されます
   */
  useEffect(() => {
    // 祝日機能が無効の場合は何もしない
    if (config.enableHolidays !== 'true') {
      setHolidays(new Set());
      return;
    }

    const fetchHolidays = async () => {
      try {
        // 現在の年の前後1年分のデータを取得
        // これにより年をまたぐタスクでも正確に表示できる
        const currentYear = new Date().getFullYear();
        const years = [currentYear - 1, currentYear, currentYear + 1];
        const allHolidays = new Set<string>();

        // 複数年のデータを並列で取得（パフォーマンス向上のため）
        await Promise.all(
          years.map(async (year) => {
            try {
              const response = await fetch(`https://holidays-jp.github.io/api/v1/${year}/date.json`);
              if (response.ok) {
                const data = await response.json();
                // 取得した祝日データをSetに追加
                Object.keys(data).forEach((date) => allHolidays.add(date));
              }
            } catch (err) {
              // 個別の年のデータ取得失敗は致命的ではないので、エラーログのみ出力
              // 他の年のデータが取得できていれば、ガントチャートは表示可能
              console.error(`[kintone-rc-gantt] ${year}年の祝日データの取得に失敗しました:`, err);
            }
          })
        );

        setHolidays(allHolidays);
      } catch (err) {
        // 全体的なエラー（ネットワーク切断など）
        // この場合は祝日なしで続行
        console.error('[kintone-rc-gantt] 祝日データの取得に失敗しました:', err);
        setHolidays(new Set());
      }
    };

    fetchHolidays();
  }, [config.enableHolidays]); // 祝日設定が変更されたときのみ再実行

  /**
   * 休日の背景の濃さをCSSで動的に適用する
   *
   * rc-ganttライブラリが生成するSVG要素のスタイルを上書きするため、
   * <style>タグを動的に生成してdocument.headに挿入します。
   *
   * クリーンアップ処理:
   * - コンポーネントのアンマウント時やopacity値変更時に古いstyleタグを削除
   * - これによりメモリリークとスタイルの競合を防ぎます
   */
  useEffect(() => {
    const opacity = parseFloat(config.weekendOpacity || '1.0');
    const styleId = 'gantt-weekend-opacity-style';

    // 既存のstyleタグを削除（設定変更時の古いスタイルを削除）
    const existingStyle = document.getElementById(styleId);
    if (existingStyle) {
      existingStyle.remove();
    }

    // 新しいstyleタグを作成してdocument.headに追加
    const style = document.createElement('style');
    style.id = styleId;
    // rc-ganttが生成する休日背景のSVG要素にopacityを適用
    style.textContent = `
      .gantt-chart-container .gantt-chart rect[fill="url(#repeat)"] {
        opacity: ${opacity} !important;
      }
    `;
    document.head.appendChild(style);

    // クリーンアップ関数: コンポーネントのアンマウント時にstyleタグを削除
    return () => {
      const styleToRemove = document.getElementById(styleId);
      if (styleToRemove) {
        styleToRemove.remove();
      }
    };
  }, [config.weekendOpacity]); // 濃さ設定が変更されたときのみ再実行

  /**
   * バー上部に表示される日数テキストの表示制御とカスタマイズ
   *
   * rc-ganttライブラリがバーの上部にデフォルトで全日数を表示するため、
   * 設定に応じてテキストの表示・非表示、または内容の書き換えを行います。
   *
   * 表示制御:
   * - showWorkingDays === 'calendar': バー上部に全日数を表示（デフォルト動作）
   * - showWorkingDays === 'working': バー上部に稼働日数を表示（DOMを書き換え）
   * - showWorkingDays === 'none': バー上部の日数を非表示
   */
  useEffect(() => {
    const styleId = 'gantt-bar-text-visibility-style';

    // 既存のstyleタグを削除
    const existingStyle = document.getElementById(styleId);
    if (existingStyle) {
      existingStyle.remove();
    }

    // 新しいstyleタグを作成
    const style = document.createElement('style');
    style.id = styleId;

    // 設定に応じてバー上部のテキスト表示を制御
    if (config.showWorkingDays === 'none') {
      // バー上部の日数テキストを非表示にする
      style.textContent = `
        .gantt-chart-container .gantt-task-bar-label {
          display: none !important;
        }
      `;
      document.head.appendChild(style);
    } else if (config.showWorkingDays === 'calendar') {
      // 全日数を表示（デフォルト動作）
      style.textContent = `
        .gantt-chart-container .gantt-task-bar-label {
          display: block !important;
        }
      `;
      document.head.appendChild(style);
    } else if (config.showWorkingDays === 'working' || config.showWorkingDays === 'startDate' || config.showWorkingDays === 'taskName') {
      // 稼働日数、開始日、タスク名を表示するため、バーラベルの内容を書き換える
      // MutationObserverでDOMの変更を監視し、バーが生成されたら内容を更新
      style.textContent = `
        .gantt-chart-container .gantt-task-bar-label {
          display: block !important;
        }
      `;
      document.head.appendChild(style);

      // バーラベルを書き換える関数
      const updateBarLabels = () => {
        const labels = document.querySelectorAll('.gantt-chart-container .gantt-task-bar-label');

        // ganttDataをフラット化（階層構造を平坦化）
        const flatTasks: GanttTask[] = [];
        const flattenTasks = (tasks: GanttTask[]) => {
          tasks.forEach((task) => {
            flatTasks.push(task);
            if (task.children && task.children.length > 0) {
              flattenTasks(task.children);
            }
          });
        };
        flattenTasks(ganttData);

        // ラベル要素をインデックスでタスクとマッピング
        labels.forEach((label, index) => {
          const labelElement = label as HTMLElement;

          // data属性で既に処理済みかチェック
          if (labelElement.getAttribute('data-updated') === 'true') {
            return;
          }

          // インデックスでタスクを取得
          const task = flatTasks[index];
          if (!task) {
            console.error('[kintone-rc-gantt] タスクが見つかりませんでした:', { index, totalTasks: flatTasks.length });
            return;
          }

          let text = '';

          if (config.showWorkingDays === 'working') {
            // 稼働日数を計算
            if (task.startDate && task.endDate) {
              const workingDays = calculateDays(task.startDate, task.endDate, true);
              if (workingDays > 0) {
                text = `${workingDays}稼働日`;
              }
            }
          } else if (config.showWorkingDays === 'startDate') {
            // 開始日を M/D(曜日) 形式で表示
            if (task.startDate) {
              text = formatDateWithDayOfWeek(task.startDate);
            }
          } else if (config.showWorkingDays === 'taskName') {
            // タスク名を表示
            if (task.name) {
              text = task.name;
            }
          }

          if (text) {
            // バーラベルのテキストを書き換え
            labelElement.textContent = text;
            // 処理済みフラグを設定
            labelElement.setAttribute('data-updated', 'true');
          }
        });
      };

      // 初回実行（少し遅延させてDOMが生成されるのを待つ）
      const initialTimer = setTimeout(updateBarLabels, 100);

      // MutationObserverでDOMの変更を監視
      const observer = new MutationObserver(() => {
        updateBarLabels();
      });

      // ガントチャートコンテナを監視対象に設定
      const container = document.querySelector('.gantt-chart-container');
      if (container) {
        observer.observe(container, {
          childList: true,
          subtree: true
        });
      }

      // クリーンアップ関数
      return () => {
        clearTimeout(initialTimer);
        observer.disconnect();
        const styleToRemove = document.getElementById(styleId);
        if (styleToRemove) {
          styleToRemove.remove();
        }
      };
    }

    // クリーンアップ関数（working以外の場合）
    return () => {
      const styleToRemove = document.getElementById(styleId);
      if (styleToRemove) {
        styleToRemove.remove();
      }
    };
  }, [config.showWorkingDays, ganttData, holidays]); // ganttDataとholidaysも依存配列に追加

  /**
   * タスクをキーで検索する再帰関数
   *
   * ガントチャートの階層構造からタスクを検索します。
   *
   * @param tasks タスク配列
   * @param key 検索するタスクのキー（レコードID）
   * @returns 見つかったタスク、または undefined
   */
  const findTaskByKey = (tasks: GanttTask[], key: string): GanttTask | undefined => {
    for (const task of tasks) {
      // タスクのキーは_recordIdまたはnameで識別
      if (task._recordId === key || task.name === key) {
        return task;
      }
      // 子タスクがある場合は再帰的に検索
      if (task.children && task.children.length > 0) {
        const found = findTaskByKey(task.children, key);
        if (found) return found;
      }
    }
    return undefined;
  };

  /**
   * kintoneレコードを取得してガントチャートデータに変換する
   *
   * このuseEffectは以下の処理を行います：
   * 1. kintone APIを呼び出してレコードを取得
   * 2. クエリにorder by句がない場合、デフォルトのソート順を追加
   * 3. レコードをガントチャート形式に変換
   * 4. エラーハンドリングとローディング状態の管理
   *
   * 依存配列: config, appId, query
   * - これらのいずれかが変更されるとデータを再取得します
   * - 例: 一覧画面の絞り込み条件を変更すると、ガントチャートも自動更新されます
   */
  useEffect(() => {
    const loadData = async () => {
      try {
        setLoading(true);
        setError(null);

        /**
         * kintoneクエリの正規化
         *
         * kintoneクエリの構文順序は厳格に定義されています：
         * 1. 条件式（where句相当）
         * 2. order by句
         * 3. limit句
         * 4. offset句
         *
         * ガントチャートは時系列順に表示すべきなので、
         * ユーザーが明示的にソート順を指定していない場合は、
         * 開始日→終了日の昇順でソートします。
         */
        let sortedQuery = query;

        if (!sortedQuery.toLowerCase().includes('order by')) {
          // order by句がない場合のみ、デフォルトのソート順を挿入
          const orderByClause = `order by ${config.startDateField} asc, ${config.endDateField} asc`;

          // limit句とoffset句を正規表現で抽出
          // (?:^|\s+) は、先頭または空白文字の後を意味します
          const limitMatch = sortedQuery.match(/(?:^|\s+)(limit\s+\d+)/i);
          const offsetMatch = sortedQuery.match(/(?:^|\s+)(offset\s+\d+)/i);

          // limit/offsetを一時的に削除して、正しい位置に再挿入
          // これにより、クエリ構文の順序を保証します
          let baseQuery = sortedQuery
            .replace(/(?:^|\s+)limit\s+\d+/i, '')
            .replace(/(?:^|\s+)offset\s+\d+/i, '')
            .trim();

          // 正しい順序で再構築: 条件式 → order by → limit → offset
          sortedQuery = baseQuery ? `${baseQuery} ${orderByClause}` : orderByClause;
          if (limitMatch) {
            sortedQuery += ` ${limitMatch[1]}`;
          }
          if (offsetMatch) {
            sortedQuery += ` ${offsetMatch[1]}`;
          }
        }

        // kintone REST APIを使用してレコードを取得
        const records = await fetchRecords(appId, sortedQuery);

        // レコードが1件もない場合はメッセージを表示
        if (records.length === 0) {
          setError('表示するレコードがありません。');
          setGanttData([]);
          return;
        }

        // kintoneレコードをガントチャート形式に変換
        // 親子関係がある場合は階層構造も構築されます
        const tasks = convertRecordsToGanttData(records, config);

        setGanttData(tasks);
      } catch (err) {
        // データ読み込みエラー
        // fetchRecords内でも詳細エラーをログ出力していますが、
        // こちらではユーザーコンテキスト（どの画面で発生したか）を含めてログ出力
        console.error('[kintone-rc-gantt] ガントチャートデータの読み込みに失敗しました:', {
          appId,
          query,
          error: err
        });
        setError('データの読み込みに失敗しました。設定を確認してください。');
      } finally {
        // 成功・失敗に関わらずローディング状態を解除
        setLoading(false);
      }
    };

    loadData();
  }, [config, appId, query]); // これらのいずれかが変更されたときに再実行

  // ローディング中の表示
  if (loading) {
    return (
      <div className="gantt-chart-container">
        <div className="gantt-loading">読み込み中...</div>
      </div>
    );
  }

  // エラー発生時の表示
  if (error) {
    return (
      <div className="gantt-chart-container">
        <div className="gantt-error">{error}</div>
      </div>
    );
  }

  // データが空の場合の表示
  // レコードが取得できたがガントチャート形式に変換した結果が空になった場合
  if (ganttData.length === 0) {
    return (
      <div className="gantt-chart-container">
        <div className="gantt-empty">表示するタスクがありません。</div>
      </div>
    );
  }

  /**
   * ガントチャートの左側テーブルに表示するカラム定義
   *
   * 現在はタスク名のみを表示していますが、将来的に追加カラムを
   * 設定できるように配列形式にしています。
   */
  const columns = [
    {
      name: 'name', // GanttTaskのnameプロパティを参照
      label: 'タスク名',
      width: 200 // カラム幅（ピクセル）
    }
  ];

  /**
   * 指定した日付が休日（土日または祝日）かどうかを判定する
   *
   * この関数はrc-ganttライブラリのisRestDayプロパティに渡されます。
   * ライブラリは各日付に対してこの関数を呼び出し、trueが返された日は
   * 背景色が異なる色で表示されます。
   *
   * @param dateStr 判定する日付（YYYY-MM-DD形式）
   * @returns true: 休日、false: 平日
   */
  const isRestDay = (dateStr: string): boolean => {
    const date = new Date(dateStr);
    const dayOfWeek = date.getDay(); // 0=日曜, 6=土曜

    // 土日チェック
    if (dayOfWeek === 0 || dayOfWeek === 6) {
      return true;
    }

    // 祝日チェック（祝日機能が有効で、かつ祝日データが取得済みの場合のみ）
    if (config.enableHolidays === 'true' && holidays.size > 0) {
      // Date型からYYYY-MM-DD形式の文字列を生成
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      const formattedDate = `${year}-${month}-${day}`;

      // 祝日Setに含まれているかチェック
      return holidays.has(formattedDate);
    }

    return false;
  };

  /**
   * 日付文字列をYYYY-MM-DD形式に正規化する
   *
   * rc-ganttライブラリは様々な日付形式を受け付けますが、
   * kintone APIに渡す際はYYYY-MM-DD形式に統一する必要があります。
   *
   * @param dateStr 正規化する日付文字列
   * @returns YYYY-MM-DD形式の日付文字列
   */
  const normalizeDateString = (dateStr: string): string => {
    // すでにYYYY-MM-DD形式の場合はそのまま返す（高速パス）
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return dateStr;
    }

    // その他の形式の場合、Date型に変換してから再フォーマット
    const date = new Date(dateStr);
    if (!isNaN(date.getTime())) {
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    }

    // パースできない場合はそのまま返す
    // これは通常発生しないはずですが、安全のため
    return dateStr;
  };

  /**
   * ガントチャート上でタスクの日付が変更されたときの処理
   *
   * この関数はrc-ganttライブラリのonUpdateプロパティに渡されます。
   * ユーザーがタスクバーをドラッグして日付を変更すると、この関数が呼び出されます。
   *
   * 処理フロー：
   * 1. ドラッグ編集が有効かチェック
   * 2. レコードIDの存在確認
   * 3. 日付をYYYY-MM-DD形式に正規化
   * 4. kintone APIを呼び出してレコードを更新
   *
   * @param record 更新対象のタスク（GanttTask型）
   * @param startDate 新しい開始日（rc-ganttが渡す文字列）
   * @param endDate 新しい終了日（rc-ganttが渡す文字列）
   * @returns true: 更新成功、false: 更新失敗
   */
  const handleUpdate = async (
    record: GanttTask,
    startDate: string,
    endDate: string
  ): Promise<boolean> => {
    // ドラッグ編集が無効の場合は更新しない
    // これにより、誤操作を防止できます
    if (config.enableDragEdit !== 'true') {
      return false;
    }

    // レコードIDが存在しない場合は更新できない
    // 通常は発生しないはずですが、データ整合性のため確認
    if (!record._recordId) {
      console.error('[kintone-rc-gantt] レコードIDが見つかりません。タスクを更新できません:', record);
      return false;
    }

    try {
      // 日付をYYYY-MM-DD形式に正規化
      // rc-ganttが渡す日付形式は様々なので、統一する必要があります
      const normalizedStartDate = normalizeDateString(startDate);
      const normalizedEndDate = normalizeDateString(endDate);

      // kintoneレコード更新用のフィールドマップを構築
      const updateFields: Record<string, { value: string }> = {
        [config.startDateField]: { value: normalizedStartDate },
        [config.endDateField]: { value: normalizedEndDate }
      };

      // kintone APIを呼び出してレコードを更新
      // updateRecord関数内でもエラーログを出力しています
      const success = await updateRecord(appId, record._recordId, updateFields);

      return success;
    } catch (error) {
      // updateRecord関数内で詳細なエラーログを出力しているため、
      // こちらでは追加のエラーログは不要
      return false;
    }
  };

  /**
   * 2つの日付間の日数を計算する
   *
   * @param startDate 開始日（YYYY-MM-DD形式）
   * @param endDate 終了日（YYYY-MM-DD形式）
   * @param excludeHolidays trueの場合、休日（土日と祝日）を除いた稼働日数を返す
   * @returns 日数（開始日と終了日を含む）
   */
  const calculateDays = (
    startDate: string,
    endDate: string,
    excludeHolidays: boolean
  ): number => {
    const start = new Date(startDate);
    const end = new Date(endDate);

    // 日付が無効な場合は0を返す
    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      return 0;
    }

    // 開始日が終了日より後の場合は0を返す
    if (start > end) {
      return 0;
    }

    // 休日を除外しない場合は、単純に日数を計算
    if (!excludeHolidays) {
      const diffTime = end.getTime() - start.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      return diffDays + 1; // 開始日と終了日を含むため+1
    }

    // 休日を除外する場合は、1日ずつループして稼働日をカウント
    let workingDays = 0;
    const current = new Date(start);

    while (current <= end) {
      const dateStr = current.toISOString().split('T')[0];
      // isRestDay関数を使用して休日かどうか判定
      if (!isRestDay(dateStr)) {
        workingDays++;
      }
      // 次の日に進む
      current.setDate(current.getDate() + 1);
    }

    return workingDays;
  };

  /**
   * 日付を M/D(曜日) 形式にフォーマットする
   *
   * @param dateStr YYYY-MM-DD形式の日付文字列
   * @returns M/D(曜日)形式の文字列（例: 2/9(月)）
   */
  const formatDateWithDayOfWeek = (dateStr: string): string => {
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) {
      return dateStr; // パース失敗時は元の文字列を返す
    }

    const month = date.getMonth() + 1; // 月は0始まりなので+1
    const day = date.getDate();
    const dayOfWeek = date.getDay();
    const dayNames = ['日', '月', '火', '水', '木', '金', '土'];

    return `${month}/${day}(${dayNames[dayOfWeek]})`;
  };

  /**
   * ガントチャートのバー左側のテキスト表示レンダリング関数
   *
   * この関数はrc-ganttライブラリのrenderLeftTextプロパティに渡されます。
   * 設定に応じて、開始日またはタスク名を表示します。
   *
   * @param barInfo バー情報（レコード、開始日、終了日などを含む）
   * @returns テキスト要素、または何も表示しない場合はnull
   */
  const renderLeftText = (barInfo: any): React.ReactNode => {
    // 表示設定を確認
    const display = config.barLeftDisplay || 'none';
    if (display === 'none') {
      return null;
    }

    // barInfoからレコード情報を取得
    const record = barInfo.record;
    if (!record) {
      return null;
    }

    let text = '';

    if (display === 'startDate' && record.startDate) {
      // 開始日を M/D(曜日) 形式でフォーマット
      text = formatDateWithDayOfWeek(record.startDate);
    } else if (display === 'taskName' && record.name) {
      // タスク名を表示
      text = record.name;
    }

    if (!text) {
      return null;
    }

    // バーの左側に表示されるテキスト要素を返す
    return (
      <span style={{
        marginRight: '8px',
        fontSize: '12px',
        color: '#666',
        whiteSpace: 'nowrap'
      }}>
        {text}
      </span>
    );
  };

  /**
   * ガントチャートのバー右側のテキスト表示レンダリング関数
   *
   * この関数はrc-ganttライブラリのrenderRightTextプロパティに渡されます。
   * 設定に応じて、終了日、タスク名、日数を表示します。
   *
   * @param barInfo バー情報（レコード、開始日、終了日などを含む）
   * @returns テキスト要素、または何も表示しない場合はnull
   */
  const renderRightText = (barInfo: any): React.ReactNode => {
    // 表示設定を確認
    const display = config.barRightDisplay || 'none';
    if (display === 'none') {
      return null;
    }

    // barInfoからレコード情報を取得
    const record = barInfo.record;
    if (!record) {
      return null;
    }

    let text = '';

    if (display === 'endDate' && record.endDate) {
      // 終了日を M/D(曜日) 形式でフォーマット
      text = formatDateWithDayOfWeek(record.endDate);
    } else if (display === 'taskName' && record.name) {
      // タスク名を表示
      text = record.name;
    } else if (display === 'calendarDays' && record.startDate && record.endDate) {
      // 暦日数を計算して表示
      const days = calculateDays(record.startDate, record.endDate, false);
      if (days > 0) {
        text = `${days}日`;
      }
    } else if (display === 'workingDays' && record.startDate && record.endDate) {
      // 稼働日数を計算して表示
      const days = calculateDays(record.startDate, record.endDate, true);
      if (days > 0) {
        text = `${days}稼働日`;
      }
    }

    if (!text) {
      return null;
    }

    // バーの右側に表示されるテキスト要素を返す
    return (
      <span style={{
        marginLeft: '8px',
        fontSize: '12px',
        color: '#666',
        whiteSpace: 'nowrap'
      }}>
        {text}
      </span>
    );
  };

  /**
   * ガントチャートのレンダリング
   *
   * rc-ganttライブラリを使用してガントチャートを描画します。
   * 主なプロパティ：
   * - data: 表示するタスクデータ
   * - columns: 左側テーブルのカラム定義
   * - locale: 日本語ロケール（"今日"ボタンなどの表示）
   * - onUpdate: タスクドラッグ時のコールバック
   * - disabled: ドラッグ無効化フラグ
   * - isRestDay: 休日判定関数
   * - renderLeftText: バー左側のテキスト表示関数
   * - renderRightText: バー右側のテキスト表示関数
   */
  return (
    <div className="gantt-chart-container" style={{ width: '100%', height: 500 }}>
      <RcGantt
        data={ganttData}
        columns={columns}
        locale={jaJP}
        onUpdate={handleUpdate}
        disabled={config.enableDragEdit !== 'true'}
        isRestDay={isRestDay}
        renderLeftText={renderLeftText}
        renderRightText={renderRightText}
      />
    </div>
  );
};
