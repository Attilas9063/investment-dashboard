"""
settings.py - 設定模組
負責：讀寫使用者偏好設定（匯率、主題、字體、備份還原）
"""

import json
from flask import Blueprint, request, jsonify, make_response
from modules import db

bp = Blueprint('settings', __name__, url_prefix='/api/settings')


@bp.route('/', methods=['GET'])
def get_settings():
    """取得目前設定"""
    return jsonify(db.get('settings') or {})


@bp.route('/', methods=['POST'])
def update_settings():
    """更新設定（部分更新）"""
    body = request.get_json()
    data = db.read()
    s = data.get('settings', {})
    for key in ['dark', 'font', 'usdRate', 'lastPriceUpdate', 'feeDiscount', 'discordWebhook']:
        if key in body:
            s[key] = body[key]
    data['settings'] = s
    db.write(data)
    return jsonify({'ok': True, 'settings': s})


@bp.route('/export', methods=['GET'])
def export_data():
    """匯出完整資料庫為 JSON 檔案"""
    data = db.read()
    response = make_response(json.dumps(data, ensure_ascii=False, indent=2))
    response.headers['Content-Type'] = 'application/json; charset=utf-8'
    response.headers['Content-Disposition'] = 'attachment; filename=investment_backup.json'
    return response


@bp.route('/import', methods=['POST'])
def import_data():
    """匯入備份 JSON 檔案（覆蓋現有資料）"""
    body = request.get_json()
    if not body.get('trades') or not isinstance(body.get('snapshots'), list):
        return jsonify({'error': '檔案格式不正確'}), 400
    body.setdefault('cashflows', [])
    body.setdefault('prices', {})
    body.setdefault('settings', {})
    db.write(body)
    return jsonify({'ok': True})


@bp.route('/clear', methods=['POST'])
def clear_data():
    """清除所有資料（保留設定）"""
    data = db.read()
    settings = data.get('settings', {})
    db.write({
        'trades': [],
        'cashflows': [],
        'snapshots': [],
        'prices': {},
        'settings': settings
    })
    return jsonify({'ok': True})


@bp.route('/futures_alert', methods=['GET'])
def get_futures_alert():
    """取得警示系統設定
    ?symbol=2330_TW.csv → 回傳該標的設定
    不帶參數 → 回傳全部
    """
    symbol = request.args.get('symbol')
    data = db.read()
    all_alerts = data.get('settings', {}).get('futures_alert', {})

    if symbol:
        return jsonify(all_alerts.get(symbol, {}))
    return jsonify(all_alerts)


@bp.route('/futures_alert', methods=['POST'])
def save_futures_alert():
    """儲存警示系統設定（以標的為 key，各自獨立）
    body: { symbol: '2330_TW.csv', position: {...} }
       或 { symbol: '2330_TW.csv', params: {...} }
    """
    body = request.get_json()
    symbol = body.get('symbol')
    if not symbol:
        return jsonify({'error': 'symbol 為必填'}), 400

    data = db.read()
    s = data.get('settings', {})
    all_alerts = s.get('futures_alert', {})
    sym_data = all_alerts.get(symbol, {})

    if 'position' in body:
        sym_data['position'] = body['position']
    if 'params' in body:
        sym_data['params'] = body['params']

    all_alerts[symbol] = sym_data
    s['futures_alert'] = all_alerts
    data['settings'] = s
    db.write(data)
    return jsonify({'ok': True})


@bp.route('/capital', methods=['GET'])
def get_capital():
    """取得資金成分設定"""
    data = db.read()
    return jsonify(data.get('settings', {}).get('capital', {}))


@bp.route('/capital', methods=['POST'])
def save_capital():
    """儲存資金成分設定"""
    body = request.get_json()
    data = db.read()
    s = data.get('settings', {})
    s['capital'] = {
        'pledgeRows':     body.get('pledgeRows', []),
        'collateralRows': body.get('collateralRows', []),
        'marginRows':     body.get('marginRows', []),
    }
    data['settings'] = s
    db.write(data)
    return jsonify({'ok': True})
