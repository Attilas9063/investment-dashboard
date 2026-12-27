"""
futures_trades.py - 期貨交易紀錄模組
負責：新增、編輯、刪除、查詢期貨交易紀錄
"""

import time
from flask import Blueprint, request, jsonify
from modules import db

bp = Blueprint('futures_trades', __name__, url_prefix='/api/futures_trades')

# 合約類型對應乘數
CONTRACT_MULTIPLIER = {
    'large_stock': 2000,   # 大股期
    'small_stock': 100,    # 小股期
    'tx':          200,    # 大台指
    'mtx':         50,     # 小台指
    'imtx':        10,     # 微台指
}

def get_multiplier(contract_type):
    return CONTRACT_MULTIPLIER.get(contract_type, 2000)


@bp.route('/', methods=['GET'])
def get_trades():
    """取得期貨交易紀錄，支援標的、日期區間篩選"""
    trades = db.get('futures_trades') or []
    symbol    = request.args.get('symbol', '')
    date_from = request.args.get('from', '')
    date_to   = request.args.get('to', '')

    if symbol:
        trades = [t for t in trades if t.get('symbol', '') == symbol]
    if date_from and date_to:
        trades = [t for t in trades if date_from <= t['date'] <= date_to]
    elif date_from:
        trades = [t for t in trades if t['date'] >= date_from]
    elif date_to:
        trades = [t for t in trades if t['date'] <= date_to]

    return jsonify(sorted(trades, key=lambda t: t['date'], reverse=True))


@bp.route('/', methods=['POST'])
def add_trade():
    """新增一筆期貨交易"""
    body = request.get_json()
    required = ['date', 'symbol', 'action', 'lots', 'price']
    for field in required:
        if not body.get(field):
            return jsonify({'error': f'缺少必填欄位：{field}'}), 400

    data = db.read()
    if 'futures_trades' not in data:
        data['futures_trades'] = []

    contract_type = body.get('contract_type', 'large_stock')

    trade = {
        'id':            int(time.time() * 1000),
        'date':          body['date'],
        'symbol':        body['symbol'],
        'contract_type': contract_type,
        'action':        body['action'],   # buy / sell / add / reduce
        'lots':          float(body['lots']),
        'price':         float(body['price']),
        'fee':           float(body.get('fee', 0)),
        'tax':           float(body.get('tax', 0)),
        'note':          body.get('note', '')
    }
    data['futures_trades'].append(trade)
    db.write(data)
    return jsonify({'ok': True, 'trade': trade})


@bp.route('/<string:trade_id>', methods=['PUT'])
def edit_trade(trade_id):
    """編輯指定期貨交易"""
    tid = int(trade_id)
    body = request.get_json()
    data = db.read()

    for i, t in enumerate(data.get('futures_trades', [])):
        if t['id'] == tid:
            data['futures_trades'][i] = {
                'id':            tid,
                'date':          body.get('date',          t['date']),
                'symbol':        body.get('symbol',        t['symbol']),
                'contract_type': body.get('contract_type', t.get('contract_type', 'large_stock')),
                'action':        body.get('action',        t['action']),
                'lots':          float(body.get('lots',    t['lots'])),
                'price':         float(body.get('price',   t['price'])),
                'fee':           float(body.get('fee',     t.get('fee', 0))),
                'tax':           float(body.get('tax',     t.get('tax', 0))),
                'note':          body.get('note',          t.get('note', ''))
            }
            db.write(data)
            return jsonify({'ok': True, 'trade': data['futures_trades'][i]})

    return jsonify({'error': '找不到此交易'}), 404


@bp.route('/<string:trade_id>', methods=['DELETE'])
def delete_trade(trade_id):
    """刪除指定期貨交易"""
    tid = int(trade_id)
    data = db.read()
    before = len(data.get('futures_trades', []))
    data['futures_trades'] = [t for t in data.get('futures_trades', []) if t['id'] != tid]
    if len(data['futures_trades']) == before:
        return jsonify({'error': '找不到此交易'}), 404
    db.write(data)
    return jsonify({'ok': True})


def calc_futures_holdings(trades):
    """從期貨交易紀錄計算目前持倉與均成本"""
    map_ = {}
    for t in sorted(trades, key=lambda x: x['date']):
        sym = t['symbol']
        contract_type = t.get('contract_type', 'large_stock')
        multiplier = get_multiplier(contract_type)
        key = f"{sym}_{contract_type}"

        if key not in map_:
            map_[key] = {
                'symbol':        sym,
                'contract_type': contract_type,
                'lots':          0.0,
                'totalCost':     0.0,
                'realizedPnl':   0.0
            }
        h = map_[key]
        fee    = t.get('fee', 0)
        tax    = t.get('tax', 0)
        lots   = t['lots']
        price  = t['price']
        action = t['action']

        if action in ('buy', 'add'):
            # totalCost 以「股」為單位：口數 × 成交價 × 每口股數 + 手續費
            h['totalCost'] += lots * price * multiplier + fee
            h['lots'] += lots
        elif action in ('sell', 'reduce'):
            avg = h['totalCost'] / (h['lots'] * multiplier) if h['lots'] > 0 else 0
            h['realizedPnl'] += (price - avg) * lots * multiplier - fee - tax
            h['totalCost'] = max(0, h['totalCost'] - avg * lots * multiplier)
            h['lots'] = max(0, h['lots'] - lots)

    result = []
    for key, h in map_.items():
        if h['lots'] > 0:
            mult = get_multiplier(h['contract_type'])
            h['avgPrice'] = round(h['totalCost'] / (h['lots'] * mult), 2) if h['lots'] > 0 else 0
            result.append(h)
    return result


@bp.route('/holdings', methods=['GET'])
def get_holdings():
    """取得目前期貨持倉"""
    trades   = db.get('futures_trades') or []
    holdings = calc_futures_holdings(trades)
    prices   = db.get('prices') or {}

    for h in holdings:
        multiplier = get_multiplier(h['contract_type'])
        cur = prices.get('FUT_' + h['symbol'], h['avgPrice'])
        h['currentPrice']   = cur
        h['multiplier']     = multiplier
        h['unrealizedPnl']  = round((cur - h['avgPrice']) * h['lots'] * multiplier, 0)
        h['unrealizedPct']  = round((cur - h['avgPrice']) / h['avgPrice'] * 100, 2) if h['avgPrice'] > 0 else 0

    return jsonify(holdings)


@bp.route('/summary', methods=['GET'])
def get_summary():
    """取得期貨損益統計摘要"""
    trades   = db.get('futures_trades') or []
    holdings = calc_futures_holdings(trades)
    prices   = db.get('prices') or {}

    realized   = sum(h['realizedPnl'] for h in calc_futures_holdings(trades))
    unrealized = 0.0
    for h in holdings:
        multiplier  = get_multiplier(h['contract_type'])
        cur         = prices.get('FUT_' + h['symbol'], h['avgPrice'])
        unrealized += (cur - h['avgPrice']) * h['lots'] * multiplier

    return jsonify({
        'realizedPnl':   round(realized, 0),
        'unrealizedPnl': round(unrealized, 0),
        'totalPnl':      round(realized + unrealized, 0),
        'tradesCount':   len(trades),
        'holdingsCount': len(holdings)
    })
