"""
assets.py - 資產水位模組
負責：新增/刪除資產快照，提供歷史圖表資料
"""

from flask import Blueprint, request, jsonify
from modules import db
from modules.holdings import calc_holdings
from modules.cashflow import calc_cash_balance

bp = Blueprint('assets', __name__, url_prefix='/api/assets')


@bp.route('/', methods=['GET'])
def get_snapshots():
    """取得所有資產快照（由新到舊）"""
    data = db.read()
    rate = float(data.get('settings', {}).get('usdRate', 32))
    snapshots = sorted(data.get('snapshots', []), key=lambda s: s['date'], reverse=True)
    for s in snapshots:
        s['totalTWD'] = round(
            (s.get('tw') or 0) +
            (s.get('us') or 0) * rate +
            (s.get('cash') or 0) +
            (s.get('other') or 0), 0
        )
    return jsonify(snapshots)


@bp.route('/autofill', methods=['GET'])
def autofill():
    """自動帶入總覽當前數值供快照使用"""
    data = db.read()
    prices = data.get('prices', {})
    rate = float(data.get('settings', {}).get('usdRate', 32))
    holdings = calc_holdings(data.get('trades', []))

    tw_val = us_val_usd = 0.0
    for h in holdings:
        k = h['market'] + '_' + h['symbol']
        cur = prices.get(k, h['avgPrice'])
        if h['market'] == 'TW':
            tw_val += h['shares'] * cur
        else:
            us_val_usd += h['shares'] * cur

    cash = calc_cash_balance(data)
    return jsonify({
        'tw': round(tw_val, 0),
        'us': round(us_val_usd, 2),
        'cash': round(cash, 0),
        'other': 0
    })


@bp.route('/', methods=['POST'])
def add_snapshot():
    """新增資產快照（同一天的會覆蓋）"""
    body = request.get_json()
    if not body.get('date'):
        return jsonify({'error': '請填寫日期'}), 400

    data = db.read()
    data['snapshots'] = [s for s in data.get('snapshots', []) if s['date'] != body['date']]
    snapshot = {
        'date': body['date'],
        'tw': float(body.get('tw') or 0),
        'us': float(body.get('us') or 0),
        'cash': float(body.get('cash') or 0),
        'other': float(body.get('other') or 0),
        'note': body.get('note', '')
    }
    data['snapshots'].append(snapshot)
    db.write(data)
    return jsonify({'ok': True, 'snapshot': snapshot})


@bp.route('/<string:date>', methods=['DELETE'])
def delete_snapshot(date):
    """刪除指定日期的快照"""
    data = db.read()
    before = len(data['snapshots'])
    data['snapshots'] = [s for s in data['snapshots'] if s['date'] != date]
    if len(data['snapshots']) == before:
        return jsonify({'error': '找不到此快照'}), 404
    db.write(data)
    return jsonify({'ok': True})
