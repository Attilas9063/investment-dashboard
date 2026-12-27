"""
watchlist.py - 觀察清單模組
負責：讀寫自選標的清單（儲存在 db.json 的 watchlist 欄位）
"""

import yfinance as yf
from flask import Blueprint, request, jsonify
from modules import db

bp = Blueprint('watchlist', __name__, url_prefix='/api/watchlist')


def fetch_tw_quote(symbol):
    """抓台股即時報價，先試 .TW（上市），失敗再試 .TWO（上櫃）"""
    for suffix in ['.TW', '.TWO']:
        try:
            ticker = yf.Ticker(symbol + suffix)
            hist = ticker.history(period='5d')
            if hist.empty or len(hist) < 2:
                continue
            info = ticker.info
            name = info.get('shortName') or info.get('longName') or symbol
            prev  = float(hist['Close'].iloc[-2])
            price = float(hist['Close'].iloc[-1])
            change     = round(price - prev, 2)
            change_pct = round((change / prev) * 100, 2)
            return {'name': name, 'price': round(price, 2), 'change': change, 'change_pct': change_pct}
        except Exception:
            continue
    return {'name': symbol, 'price': None, 'change': None, 'change_pct': None}


def fetch_us_quote(symbol):
    """抓美股即時報價"""
    try:
        ticker = yf.Ticker(symbol)
        hist = ticker.history(period='5d')
        if hist.empty or len(hist) < 2:
            return {'name': symbol, 'price': None, 'change': None, 'change_pct': None}
        info = ticker.info
        name = info.get('shortName') or info.get('longName') or symbol
        prev  = float(hist['Close'].iloc[-2])
        price = float(hist['Close'].iloc[-1])
        change     = round(price - prev, 2)
        change_pct = round((change / prev) * 100, 2)
        return {'name': name, 'price': round(price, 2), 'change': change, 'change_pct': change_pct}
    except Exception:
        return {'name': symbol, 'price': None, 'change': None, 'change_pct': None}


@bp.route('/', methods=['GET'])
def get_watchlist():
    """取得觀察清單"""
    data = db.read()
    return jsonify(data.get('watchlist', []))


@bp.route('/quotes', methods=['GET'])
def get_quotes():
    """取得觀察清單所有標的的即時股價"""
    data = db.read()
    items = data.get('watchlist', [])

    result = []
    for item in items:
        symbol = item['symbol']
        market = item['market']
        if market == 'TW':
            q = fetch_tw_quote(symbol)
        else:
            q = fetch_us_quote(symbol)
        result.append({
            'symbol':     symbol,
            'market':     market,
            'name':       q['name'],
            'price':      q['price'],
            'change':     q['change'],
            'change_pct': q['change_pct'],
        })

    return jsonify(result)


@bp.route('/reorder', methods=['POST'])
def reorder():
    """更新排序
    body: { order: ['US:NVDA', 'TW:2330', ...] }  ← market:symbol 組合
    """
    body = request.get_json()
    new_order = body.get('order', [])

    data = db.read()
    watchlist = data.get('watchlist', [])

    # 依新順序重排
    key_map = {f"{x['market']}:{x['symbol']}": x for x in watchlist}
    reordered = [key_map[k] for k in new_order if k in key_map]
    # 補上不在 new_order 裡的項目（保險用）
    existing_keys = set(new_order)
    for x in watchlist:
        if f"{x['market']}:{x['symbol']}" not in existing_keys:
            reordered.append(x)

    data['watchlist'] = reordered
    db.write(data)
    return jsonify({'ok': True})


@bp.route('/', methods=['POST'])
def add_symbol():
    """新增標的"""
    body = request.get_json()
    symbol = (body.get('symbol') or '').strip().upper()
    market = (body.get('market') or '').strip().upper()

    if not symbol or market not in ('TW', 'US'):
        return jsonify({'error': 'symbol 和 market（TW/US）為必填'}), 400

    data = db.read()
    watchlist = data.get('watchlist', [])

    for item in watchlist:
        if item['symbol'] == symbol and item['market'] == market:
            return jsonify({'error': '標的已存在'}), 400

    watchlist.append({'symbol': symbol, 'market': market})
    data['watchlist'] = watchlist
    db.write(data)
    return jsonify({'ok': True})


@bp.route('/<market>/<symbol>', methods=['DELETE'])
def delete_symbol(market, symbol):
    """刪除標的"""
    data = db.read()
    watchlist = data.get('watchlist', [])
    new_list = [x for x in watchlist if not (x['symbol'] == symbol.upper() and x['market'] == market.upper())]
    if len(new_list) == len(watchlist):
        return jsonify({'error': '標的不存在'}), 404
    data['watchlist'] = new_list
    db.write(data)
    return jsonify({'ok': True})
