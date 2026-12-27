"""
holdings.py - 持股計算模組
負責：從交易紀錄自動計算均價、股數、未實現損益、已實現損益
"""

import math
import requests as req
from flask import Blueprint, request, jsonify
from modules import db

bp = Blueprint('holdings', __name__, url_prefix='/api/holdings')


def fetch_tw_price(symbol):
    """從證交所 API 抓台股股價（後端，無 CORS 限制）"""
    for prefix in ['tse', 'otc']:
        try:
            url = f'https://mis.twse.com.tw/stock/api/getStockInfo.jsp?ex_ch={prefix}_{symbol}.tw&json=1&delay=0'
            r = req.get(url, timeout=5)
            data = r.json()
            arr = data.get('msgArray', [])
            if arr:
                z = arr[0].get('z', '-')
                y = arr[0].get('y', '-')
                if z and z != '-':
                    return float(z)
                if y and y != '-':
                    return float(y)
        except Exception:
            pass
    return None


def fetch_us_price(symbol):
    """從 Yahoo Finance 抓美股股價（後端）"""
    try:
        url = f'https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?interval=1d&range=5d'
        headers = {'User-Agent': 'Mozilla/5.0'}
        r = req.get(url, headers=headers, timeout=8)
        data = r.json()
        price = data.get('chart', {}).get('result', [{}])[0].get('meta', {}).get('regularMarketPrice')
        return float(price) if price else None
    except Exception:
        return None


@bp.route('/fetch_prices', methods=['POST'])
def fetch_prices():
    """後端統一抓取所有持股股價"""
    data = db.read()
    trades = data.get('trades', [])
    holdings = calc_holdings(trades)

    succeeded = []
    failed = []

    for h in holdings:
        price = None
        if h['market'] == 'TW':
            price = fetch_tw_price(h['symbol'])
        else:
            price = fetch_us_price(h['symbol'])

        if price is not None:
            data['prices'][h['market'] + '_' + h['symbol']] = price
            succeeded.append(h['symbol'])
        else:
            failed.append(h['symbol'])

    db.write(data)
    return jsonify({'ok': True, 'succeeded': succeeded, 'failed': failed})


def calc_holdings(trades):
    """從交易紀錄計算目前持股"""
    map_ = {}
    for t in sorted(trades, key=lambda x: x['date']):
        k = t['market'] + '_' + t['symbol']
        if k not in map_:
            map_[k] = {
                'market': t['market'],
                'symbol': t['symbol'],
                'name': t['name'],
                'shares': 0.0,
                'totalCost': 0.0,
                'totalCostTWD': 0.0,   # 美股用：以買進當時匯率換算的TWD成本
                'realizedPnl': 0.0
            }
        h = map_[k]
        fee = t.get('fee', 0)
        tax = t.get('tax', 0)
        adj = t.get('adjustment', 0)
        ex_rate = float(t.get('exRate', 0) or 0)

        if t['dir'] == 'buy':
            cost_usd = t['shares'] * t['price'] + fee + adj
            h['totalCost'] += cost_usd
            h['shares'] += t['shares']
            if t['market'] == 'US' and ex_rate > 0:
                h['totalCostTWD'] += cost_usd * ex_rate
            else:
                h['totalCostTWD'] += cost_usd  # 台股直接加
        else:
            avg = h['totalCost'] / h['shares'] if h['shares'] > 0 else 0
            avg_twd_ratio = h['totalCostTWD'] / h['totalCost'] if h['totalCost'] > 0 else 1
            sell_amount = t['shares'] * t['price']
            h['realizedPnl'] += sell_amount - avg * t['shares'] - fee - tax - adj
            reduce = avg * t['shares']
            h['totalCost'] = max(0, h['totalCost'] - reduce)
            h['totalCostTWD'] = max(0, h['totalCostTWD'] - reduce * avg_twd_ratio)
            h['shares'] = max(0, h['shares'] - t['shares'])

    result = []
    for k, h in map_.items():
        if h['shares'] > 0.0001:
            avg = h['totalCost'] / h['shares'] if h['shares'] > 0 else 0
            h['avgPrice'] = round(avg, 4)
            result.append(h)
    return result


def calc_realized_pnl(trades):
    """計算歷史累計已實現損益"""
    map_ = {}
    total = 0.0
    for t in sorted(trades, key=lambda x: x['date']):
        k = t['market'] + '_' + t['symbol']
        if k not in map_:
            map_[k] = {'shares': 0.0, 'totalCost': 0.0}
        h = map_[k]
        fee = t.get('fee', 0)
        tax = t.get('tax', 0)
        adj = t.get('adjustment', 0)
        if t['dir'] == 'buy':
            h['totalCost'] += t['shares'] * t['price'] + fee + adj
            h['shares'] += t['shares']
        else:
            avg = h['totalCost'] / h['shares'] if h['shares'] > 0 else 0
            sell_amount = t['shares'] * t['price']
            total += sell_amount - avg * t['shares'] - fee - tax - adj
            h['totalCost'] = max(0, h['totalCost'] - avg * t['shares'])
            h['shares'] = max(0, h['shares'] - t['shares'])
    return total


@bp.route('/', methods=['GET'])
def get_holdings():
    """取得目前持股列表（含均價、損益）"""
    data = db.read()
    trades = data.get('trades', [])
    prices = data.get('prices', {})
    rate = float(data.get('settings', {}).get('usdRate', 32))
    market_filter = request.args.get('market', 'all')

    holdings = calc_holdings(trades)
    if market_filter != 'all':
        holdings = [h for h in holdings if h['market'] == market_filter]

    for h in holdings:
        k = h['market'] + '_' + h['symbol']
        cur_price = prices.get(k, h['avgPrice'])
        h['currentPrice'] = cur_price
        val_orig = h['shares'] * cur_price
        if h['market'] == 'US':
            val_twd = val_orig * rate
            cost_twd = h['totalCostTWD']   # 用買進當時匯率，固定不動
        else:
            val_twd = val_orig
            cost_twd = h['totalCost']
        h['valueTWD'] = round(val_twd, 2)
        h['costTWD'] = round(cost_twd, 2)
        h['unrealizedPnl'] = round(val_twd - cost_twd, 2)
        h['unrealizedPct'] = round((val_twd - cost_twd) / cost_twd * 100, 2) if cost_twd > 0 else 0

    return jsonify(holdings)


@bp.route('/summary', methods=['GET'])
def get_summary():
    """取得總覽摘要數據"""
    data = db.read()
    trades = data.get('trades', [])
    prices = data.get('prices', {})
    cashflows = data.get('cashflows', [])
    rate = float(data.get('settings', {}).get('usdRate', 32))

    holdings = calc_holdings(trades)
    tw_cost = tw_val = us_cost_twd = us_val_twd = 0.0

    for h in holdings:
        k = h['market'] + '_' + h['symbol']
        avg = h['avgPrice']
        cur = prices.get(k, avg)
        if h['market'] == 'TW':
            tw_cost += h['totalCost']
            tw_val += h['shares'] * cur
        else:
            us_cost_twd += h['totalCostTWD']   # 固定買進匯率
            us_val_twd += h['shares'] * cur * rate

    # 現金餘額
    cash = sum(c['amount'] if c['type'] == 'in' else -c['amount'] for c in cashflows)
    for t in trades:
        m = rate if t['market'] == 'US' else 1
        gross = t['shares'] * t['price'] * m
        fee = t.get('fee', 0) * m
        tax = t.get('tax', 0) * m
        adj = t.get('adjustment', 0) * m
        if t['dir'] == 'sell':
            cash += gross - fee - tax - adj
        else:
            cash -= gross + fee + adj

    realized = calc_realized_pnl(trades)
    total_cost = tw_cost + us_cost_twd
    total_val = tw_val + us_val_twd
    unrealized = total_val - total_cost

    return jsonify({
        'twVal': round(tw_val, 0),
        'twCost': round(tw_cost, 0),
        'usValTWD': round(us_val_twd, 0),
        'usCostTWD': round(us_cost_twd, 0),
        'totalVal': round(total_val, 0),
        'totalCost': round(total_cost, 0),
        'unrealizedPnl': round(unrealized, 0),
        'unrealizedPct': round(unrealized / total_cost * 100, 2) if total_cost > 0 else 0,
        'realizedPnl': round(realized, 0),
        'cashBalance': round(cash, 0),
        'totalAsset': round(total_val + cash, 0),
        'holdingsCount': len(holdings),
        'tradesCount': len(trades),
        'rate': rate
    })


@bp.route('/prices', methods=['POST'])
def update_price():
    """更新單支股票目前股價"""
    body = request.get_json()
    key = body.get('key')
    price = body.get('price')
    if not key or price is None:
        return jsonify({'error': '缺少 key 或 price'}), 400
    data = db.read()
    data['prices'][key] = float(price)
    db.write(data)
    return jsonify({'ok': True})
