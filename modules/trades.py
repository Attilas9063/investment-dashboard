"""
trades.py - 交易紀錄模組
負責：新增、編輯、刪除、查詢買賣交易紀錄
"""

import time
import math
from flask import Blueprint, request, jsonify
from modules import db
from modules.holdings import calc_holdings

bp = Blueprint('trades', __name__, url_prefix='/api/trades')


def calc_tw_fee(amount):
    """台股手續費：金額 × 0.001425 × 0.6，無條件捨去"""
    return math.floor(amount * 0.001425 * 0.6)

def calc_tw_tax(amount):
    """台股證交稅：金額 × 0.003，無條件捨去"""
    return math.floor(amount * 0.003)


@bp.route('/', methods=['GET'])
def get_trades():
    """取得交易紀錄，支援市場、日期區間篩選"""
    trades = db.get('trades') or []
    market = request.args.get('market', '')
    date_from = request.args.get('from', '')
    date_to = request.args.get('to', '')
    query = request.args.get('q', '').lower()

    if market:
        trades = [t for t in trades if t.get('market') == market]
    if date_from and date_to:
        trades = [t for t in trades if date_from <= t['date'] <= date_to]
    elif date_from:
        trades = [t for t in trades if t['date'] >= date_from]
    elif date_to:
        trades = [t for t in trades if t['date'] <= date_to]
    if query:
        trades = [t for t in trades if
                  query in t.get('symbol', '').lower() or
                  query in t.get('name', '').lower()]

    return jsonify(sorted(trades, key=lambda t: t['date'], reverse=True))


@bp.route('/all', methods=['GET'])
def get_all_trades():
    """取得全部交易（供損益計算用，不篩選日期）"""
    trades = db.get('trades') or []
    market = request.args.get('market', '')
    if market:
        trades = [t for t in trades if t.get('market') == market]
    return jsonify(sorted(trades, key=lambda t: t['date'], reverse=True))


@bp.route('/', methods=['POST'])
def add_trade():
    """新增一筆交易"""
    body = request.get_json()
    required = ['date', 'market', 'symbol', 'dir', 'shares', 'price']
    for field in required:
        if not body.get(field):
            return jsonify({'error': f'缺少必填欄位：{field}'}), 400

    data = db.read()
    shares = float(body['shares'])
    price = float(body['price'])
    amount = shares * price
    market = body['market']
    direction = body['dir']

    fee = float(body.get('fee', 0))
    tax = float(body.get('tax', 0))
    if market == 'TW':
        if fee == 0:
            fee = calc_tw_fee(amount)
        if direction == 'sell' and tax == 0:
            tax = calc_tw_tax(amount)

    ex_rate = float(body.get('exRate', 0))
    if market == 'US' and ex_rate == 0:
        ex_rate = float(data.get('settings', {}).get('usdRate', 32))

    trade = {
        'id':         int(time.time() * 1000),
        'date':       body['date'],
        'market':     market,
        'symbol':     body['symbol'].upper(),
        'name':       body.get('name', body['symbol'].upper()),
        'dir':        direction,
        'shares':     shares,
        'price':      price,
        'fee':        fee,
        'tax':        tax,
        'adjustment': float(body.get('adjustment', 0)),
        'exRate':     ex_rate,
        'note':       body.get('note', '')
    }
    data['trades'].append(trade)
    db.write(data)
    return jsonify({'ok': True, 'trade': trade})


@bp.route('/<string:trade_id>', methods=['PUT'])
def edit_trade(trade_id):
    """編輯指定交易"""
    tid = int(trade_id)
    body = request.get_json()
    data = db.read()
    found = False
    idx = -1
    for i, t in enumerate(data['trades']):
        if t['id'] == tid:
            shares = float(body.get('shares', t['shares']))
            price = float(body.get('price', t['price']))
            amount = shares * price
            market = body.get('market', t['market'])
            direction = body.get('dir', t['dir'])

            fee = float(body.get('fee', 0))
            tax = float(body.get('tax', 0))
            if market == 'TW':
                if fee == 0:
                    fee = calc_tw_fee(amount)
                if direction == 'sell' and tax == 0:
                    tax = calc_tw_tax(amount)

            ex_rate = float(body.get('exRate', t.get('exRate', 0)))
            if market == 'US' and ex_rate == 0:
                ex_rate = float(data.get('settings', {}).get('usdRate', 32))

            data['trades'][i] = {
                'id':         tid,
                'date':       body.get('date', t['date']),
                'market':     market,
                'symbol':     body.get('symbol', t['symbol']).upper(),
                'name':       body.get('name', t['name']),
                'dir':        direction,
                'shares':     shares,
                'price':      price,
                'fee':        fee,
                'tax':        tax,
                'adjustment': float(body.get('adjustment', t.get('adjustment', 0))),
                'exRate':     ex_rate,
                'note':       body.get('note', t.get('note', ''))
            }
            found = True
            idx = i
            break
    if not found:
        return jsonify({'error': '找不到此交易'}), 404
    db.write(data)
    return jsonify({'ok': True, 'trade': data['trades'][idx]})


@bp.route('/<string:trade_id>', methods=['DELETE'])
def delete_trade(trade_id):
    """刪除指定交易，並自動清除已無持股的 prices 快取"""
    tid = int(trade_id)
    data = db.read()
    before = len(data['trades'])
    data['trades'] = [t for t in data['trades'] if t['id'] != tid]
    if len(data['trades']) == before:
        return jsonify({'error': '找不到此交易'}), 404

    # 計算刪除後仍有持股的 key 集合
    current_holdings = calc_holdings(data['trades'])
    valid_keys = {h['market'] + '_' + h['symbol'] for h in current_holdings}

    # 清除已無持股的 prices 快取
    data['prices'] = {k: v for k, v in data.get('prices', {}).items() if k in valid_keys}

    db.write(data)
    return jsonify({'ok': True})
