import React, { useEffect, useState } from 'react';
import { PluginConfig, KintoneField } from '../types';
import { fetchFields, filterFieldsByType } from '../utils/kintoneApi';

/**
 * 設定画面コンポーネントのプロパティ
 */
interface ConfigProps {
  /** プラグインID（kintoneが自動的に付与する一意の識別子） */
  pluginId: string;
}

/**
 * プラグイン設定画面コンポーネント
 *
 * このコンポーネントは以下の機能を提供します：
 * 1. プラグインの既存設定を読み込んで表示
 * 2. アプリのフィールド情報を取得してドロップダウンリストに表示
 * 3. ユーザーの入力を検証して設定を保存
 * 4. ガントチャートの表示オプション（ドラッグ編集、祝日表示、背景の濃さ）を設定
 *
 * 設定画面は kintone の管理画面からアクセスでき、保存された設定は
 * プラグインIDをキーとして kintone 内部に保存されます。
 */
export const Config: React.FC<ConfigProps> = ({ pluginId }) => {
  // プラグイン設定の状態管理
  // デフォルト値を設定しておくことで、初回表示時も正常に動作する
  const [config, setConfig] = useState<PluginConfig>({
    taskNameField: '',
    startDateField: '',
    endDateField: '',
    parentTaskField: '',
    enableDragEdit: 'false', // デフォルトは無効（誤操作防止のため）
    weekendOpacity: '1.0', // デフォルトは100%（濃い）
    enableHolidays: 'false', // デフォルトは無効（外部APIアクセスを最小限に）
    barLeftDisplay: 'startDate', // デフォルトはバー左側に開始日を表示
    barRightDisplay: 'endDate', // デフォルトはバー右側に終了日を表示
    showWorkingDays: 'working' // デフォルトはバー上部に稼働日数を表示
  });

  // アプリのフィールド情報を型別に管理
  // 設定画面で適切なフィールドのみをドロップダウンに表示するため
  const [fields, setFields] = useState<{
    textFields: KintoneField[]; // タスク名用（文字列型フィールド）
    dateFields: KintoneField[]; // 開始日・終了日用（日付型フィールド）
    numberFields: KintoneField[]; // 親タスクID用（数値型フィールド）
  }>({
    textFields: [],
    dateFields: [],
    numberFields: []
  });

  // ローディング状態の管理
  // フィールド情報の取得中はローディング表示を行う
  const [loading, setLoading] = useState<boolean>(true);

  /**
   * コンポーネントのマウント時に実行される初期化処理
   *
   * 1. 既存のプラグイン設定を読み込む
   * 2. アプリのフィールド情報を取得
   * 3. フィールド情報を型別にフィルタリング
   */
  useEffect(() => {
    const loadConfig = async () => {
      try {
        // 既存の設定を読み込む
        // 初回設定時は空オブジェクトが返される
        const existingConfig = window.kintone.plugin.app.getConfig(pluginId);
        if (existingConfig && Object.keys(existingConfig).length > 0) {
          // 既存の設定がある場合、デフォルト値とマージして設定
          // これにより、新しく追加された設定項目にもデフォルト値が適用される
          setConfig({
            taskNameField: existingConfig.taskNameField || '',
            startDateField: existingConfig.startDateField || '',
            endDateField: existingConfig.endDateField || '',
            parentTaskField: existingConfig.parentTaskField || '',
            enableDragEdit: existingConfig.enableDragEdit || 'false',
            weekendOpacity: existingConfig.weekendOpacity || '1.0',
            enableHolidays: existingConfig.enableHolidays || 'false',
            barLeftDisplay: existingConfig.barLeftDisplay || 'startDate',
            barRightDisplay: existingConfig.barRightDisplay || 'endDate',
            showWorkingDays: existingConfig.showWorkingDays || 'working'
          });
        }

        // フィールド情報を取得
        const appId = window.kintone.app.getId();
        if (appId) {
          // kintone REST APIを使用してフィールド情報を取得
          const allFields = await fetchFields(appId);

          // フィールドを型別にフィルタリング
          // これにより、各設定項目に適切なフィールドのみを表示できる
          setFields({
            // タスク名フィールド: 文字列型のフィールド
            textFields: filterFieldsByType(allFields, [
              'SINGLE_LINE_TEXT', // 1行テキスト
              'MULTI_LINE_TEXT', // 複数行テキスト
              'RICH_TEXT' // リッチテキスト
            ]),
            // 開始日・終了日フィールド: 日付型のフィールド
            dateFields: filterFieldsByType(allFields, ['DATE', 'DATETIME']),
            // 親タスクIDフィールド: 数値型のフィールド
            numberFields: filterFieldsByType(allFields, ['NUMBER', 'RECORD_NUMBER'])
          });
        }
      } catch (err) {
        // フィールド情報の取得に失敗した場合
        // kintoneApiモジュールでもエラーログを出力しているが、
        // こちらではユーザーに分かりやすいメッセージを表示
        console.error('[kintone-rc-gantt] 設定の読み込みに失敗しました:', err);
        alert('フィールド情報の取得に失敗しました。ページを再読み込みしてください。');
      } finally {
        // エラーの有無に関わらずローディング状態を解除
        setLoading(false);
      }
    };

    loadConfig();
  }, [pluginId]); // pluginIdが変更された場合のみ再実行

  /**
   * 保存ボタンがクリックされたときの処理
   *
   * 1. 必須項目のバリデーション
   * 2. 設定の保存
   * 3. アプリ設定画面へのリダイレクト
   */
  const handleSave = () => {
    // 必須項目のチェック
    // タスク名、開始日、終了日は必須
    if (!config.taskNameField || !config.startDateField || !config.endDateField) {
      alert('必須項目を全て入力してください。');
      return;
    }

    // 設定を保存
    // kintone プラグイン APIを使用して設定を永続化
    window.kintone.plugin.app.setConfig(config, () => {
      alert('設定を保存しました。');
      // 保存成功後、アプリのフロー設定画面にリダイレクト
      // ユーザーはここでアプリの更新を適用できる
      window.location.href = '/k/admin/app/flow?app=' + window.kintone.app.getId();
    });
  };

  /**
   * キャンセルボタンがクリックされたときの処理
   *
   * 設定を保存せずにアプリ設定画面に戻る
   */
  const handleCancel = () => {
    window.location.href = '/k/admin/app/flow?app=' + window.kintone.app.getId();
  };

  // ローディング中は簡潔なメッセージを表示
  if (loading) {
    return <div className="config-loading">読み込み中...</div>;
  }

  return (
    <div className="config-container">
      <div className="config-section">
        {/* 保存・キャンセルボタン（上部配置） */}
        <div className="config-buttons">
          <button type="button" className="config-button config-button-save" onClick={handleSave}>
            保存
          </button>
          <button type="button" className="config-button config-button-cancel" onClick={handleCancel}>
            キャンセル
          </button>
        </div>

        {/* ドラッグ編集の有効化オプション */}
        <div className="config-field">
          <label className="config-label">
            <input
              type="checkbox"
              checked={config.enableDragEdit === 'true'}
              onChange={(e) => setConfig({ ...config, enableDragEdit: e.target.checked ? 'true' : 'false' })}
              style={{ marginRight: '8px' }}
            />
            チャートのドラッグによるレコード更新を可能にする
          </label>
        </div>

        {/* 祝日表示の有効化オプション */}
        <div className="config-field">
          <label className="config-label">
            <input
              type="checkbox"
              checked={config.enableHolidays === 'true'}
              onChange={(e) => setConfig({ ...config, enableHolidays: e.target.checked ? 'true' : 'false' })}
              style={{ marginRight: '8px' }}
            />
            日本の祝日を休日として表示する
          </label>
          <p className="config-help">
            チェックを入れると、チャートを表示する度に https://holidays-jp.github.io/api/v1 へアクセスし、日本の祝日データを取得して休日として表示します。
          </p>
        </div>

        {/* 休日の背景の濃さ調整 */}
        <div className="config-field">
          <label className="config-label" htmlFor="weekendOpacity">
            休日の背景の濃さ
          </label>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <input
              type="range"
              id="weekendOpacity"
              min="0.5"
              max="1.0"
              step="0.1"
              value={config.weekendOpacity || '1.0'}
              onChange={(e) => setConfig({ ...config, weekendOpacity: e.target.value })}
              style={{ flex: 1 }}
            />
            {/* パーセント表示: 0.5→0%, 1.0→100% */}
            <span style={{ minWidth: '40px', textAlign: 'right' }}>
              {Math.round((parseFloat(config.weekendOpacity || '1.0') - 0.5) / 0.5 * 100)}%
            </span>
          </div>
          <p className="config-help">
            休日の背景の濃さを調整できます。左に動かすと薄く、右に動かすと濃くなります。
          </p>
        </div>

        {/* タスク名フィールドの選択（必須） */}
        <div className="config-field">
          <label className="config-label" htmlFor="taskNameField">
            <span className="config-required">*</span>
            タスク名フィールド
          </label>
          <select
            id="taskNameField"
            className="config-select"
            value={config.taskNameField}
            onChange={(e) => setConfig({ ...config, taskNameField: e.target.value })}
          >
            <option value="">-- 選択してください --</option>
            {/* 文字列型フィールドのみを選択肢として表示 */}
            {fields.textFields.map((field) => (
              <option key={field.code} value={field.code}>
                {field.label} ({field.code})
              </option>
            ))}
          </select>
        </div>

        {/* 開始日フィールドの選択（必須） */}
        <div className="config-field">
          <label className="config-label" htmlFor="startDateField">
            <span className="config-required">*</span>
            開始日フィールド
          </label>
          <select
            id="startDateField"
            className="config-select"
            value={config.startDateField}
            onChange={(e) => setConfig({ ...config, startDateField: e.target.value })}
          >
            <option value="">-- 選択してください --</option>
            {/* 日付型フィールドのみを選択肢として表示 */}
            {fields.dateFields.map((field) => (
              <option key={field.code} value={field.code}>
                {field.label} ({field.code})
              </option>
            ))}
          </select>
        </div>

        {/* 終了日フィールドの選択（必須） */}
        <div className="config-field">
          <label className="config-label" htmlFor="endDateField">
            <span className="config-required">*</span>
            終了日フィールド
          </label>
          <select
            id="endDateField"
            className="config-select"
            value={config.endDateField}
            onChange={(e) => setConfig({ ...config, endDateField: e.target.value })}
          >
            <option value="">-- 選択してください --</option>
            {/* 日付型フィールドのみを選択肢として表示 */}
            {fields.dateFields.map((field) => (
              <option key={field.code} value={field.code}>
                {field.label} ({field.code})
              </option>
            ))}
          </select>
        </div>

        {/* 親タスクIDフィールドの選択（オプション） */}
        <div className="config-field">
          <label className="config-label" htmlFor="parentTaskField">
            親タスクIDフィールド（オプション）
          </label>
          <select
            id="parentTaskField"
            className="config-select"
            value={config.parentTaskField || ''}
            onChange={(e) => setConfig({ ...config, parentTaskField: e.target.value })}
          >
            <option value="">-- 使用しない --</option>
            {/* 数値型フィールドのみを選択肢として表示 */}
            {fields.numberFields.map((field) => (
              <option key={field.code} value={field.code}>
                {field.label} ({field.code})
              </option>
            ))}
          </select>
          <p className="config-help">
            親子関係を持つタスクを表示する場合は、親タスクのレコード番号を格納するフィールドを指定してください。
          </p>
        </div>

        {/* バー左側の表示設定 */}
        <div className="config-field">
          <label className="config-label" htmlFor="barLeftDisplay">
            バー左側の表示
          </label>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <label style={{ display: 'flex', alignItems: 'center' }}>
              <input
                type="radio"
                name="barLeftDisplay"
                value="none"
                checked={config.barLeftDisplay === 'none'}
                onChange={(e) => setConfig({ ...config, barLeftDisplay: e.target.value })}
                style={{ marginRight: '8px' }}
              />
              何も表示しない
            </label>
            <label style={{ display: 'flex', alignItems: 'center' }}>
              <input
                type="radio"
                name="barLeftDisplay"
                value="startDate"
                checked={config.barLeftDisplay === 'startDate'}
                onChange={(e) => setConfig({ ...config, barLeftDisplay: e.target.value })}
                style={{ marginRight: '8px' }}
              />
              開始日を表示（例: 2/9(月)）
            </label>
            <label style={{ display: 'flex', alignItems: 'center' }}>
              <input
                type="radio"
                name="barLeftDisplay"
                value="taskName"
                checked={config.barLeftDisplay === 'taskName'}
                onChange={(e) => setConfig({ ...config, barLeftDisplay: e.target.value })}
                style={{ marginRight: '8px' }}
              />
              タスク名を表示
            </label>
          </div>
        </div>

        {/* バー上部の表示設定 */}
        <div className="config-field">
          <label className="config-label" htmlFor="showWorkingDays">
            バー上部の表示
          </label>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <label style={{ display: 'flex', alignItems: 'center' }}>
              <input
                type="radio"
                name="showWorkingDays"
                value="none"
                checked={config.showWorkingDays === 'none'}
                onChange={(e) => setConfig({ ...config, showWorkingDays: e.target.value })}
                style={{ marginRight: '8px' }}
              />
              何も表示しない
            </label>
            <label style={{ display: 'flex', alignItems: 'center' }}>
              <input
                type="radio"
                name="showWorkingDays"
                value="startDate"
                checked={config.showWorkingDays === 'startDate'}
                onChange={(e) => setConfig({ ...config, showWorkingDays: e.target.value })}
                style={{ marginRight: '8px' }}
              />
              開始日を表示（例: 2/9(月)）
            </label>
            <label style={{ display: 'flex', alignItems: 'center' }}>
              <input
                type="radio"
                name="showWorkingDays"
                value="taskName"
                checked={config.showWorkingDays === 'taskName'}
                onChange={(e) => setConfig({ ...config, showWorkingDays: e.target.value })}
                style={{ marginRight: '8px' }}
              />
              タスク名を表示
            </label>
            <label style={{ display: 'flex', alignItems: 'center' }}>
              <input
                type="radio"
                name="showWorkingDays"
                value="calendar"
                checked={config.showWorkingDays === 'calendar'}
                onChange={(e) => setConfig({ ...config, showWorkingDays: e.target.value })}
                style={{ marginRight: '8px' }}
              />
              暦日数を表示（例: 5 日）
            </label>
            <label style={{ display: 'flex', alignItems: 'center' }}>
              <input
                type="radio"
                name="showWorkingDays"
                value="working"
                checked={config.showWorkingDays === 'working'}
                onChange={(e) => setConfig({ ...config, showWorkingDays: e.target.value })}
                style={{ marginRight: '8px' }}
              />
              稼働日数を表示（例: 4稼働日）
            </label>
          </div>
        </div>

        {/* バー右側の表示設定 */}
        <div className="config-field">
          <label className="config-label" htmlFor="barRightDisplay">
            バー右側の表示
          </label>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <label style={{ display: 'flex', alignItems: 'center' }}>
              <input
                type="radio"
                name="barRightDisplay"
                value="none"
                checked={config.barRightDisplay === 'none'}
                onChange={(e) => setConfig({ ...config, barRightDisplay: e.target.value })}
                style={{ marginRight: '8px' }}
              />
              何も表示しない
            </label>
            <label style={{ display: 'flex', alignItems: 'center' }}>
              <input
                type="radio"
                name="barRightDisplay"
                value="endDate"
                checked={config.barRightDisplay === 'endDate'}
                onChange={(e) => setConfig({ ...config, barRightDisplay: e.target.value })}
                style={{ marginRight: '8px' }}
              />
              終了日を表示（例: 2/13(金)）
            </label>
            <label style={{ display: 'flex', alignItems: 'center' }}>
              <input
                type="radio"
                name="barRightDisplay"
                value="taskName"
                checked={config.barRightDisplay === 'taskName'}
                onChange={(e) => setConfig({ ...config, barRightDisplay: e.target.value })}
                style={{ marginRight: '8px' }}
              />
              タスク名を表示
            </label>
            <label style={{ display: 'flex', alignItems: 'center' }}>
              <input
                type="radio"
                name="barRightDisplay"
                value="calendarDays"
                checked={config.barRightDisplay === 'calendarDays'}
                onChange={(e) => setConfig({ ...config, barRightDisplay: e.target.value })}
                style={{ marginRight: '8px' }}
              />
              暦日数を表示（例: 5日）
            </label>
            <label style={{ display: 'flex', alignItems: 'center' }}>
              <input
                type="radio"
                name="barRightDisplay"
                value="workingDays"
                checked={config.barRightDisplay === 'workingDays'}
                onChange={(e) => setConfig({ ...config, barRightDisplay: e.target.value })}
                style={{ marginRight: '8px' }}
              />
              稼働日数を表示（例: 4稼働日）
            </label>
          </div>
        </div>
      </div>
    </div>
  );
};
