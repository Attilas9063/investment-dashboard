"""
macro.py - 總經指標資料模組
抓取 VIX / 美債 / 黃金 / 原油 資料，存入 db.json
路由：/api/macro/
"""

import requests
from datetime import datetime
from flask import Blueprint, jsonify
from modules import db

bp = Blueprint('macro', __name__, url_prefix='/api/macro')

HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Accept': 'application/json, text/plain, */*',
    'Accept-Language': 'en-US,en;q=0.9',
    'Origin': 'https://finance.yahoo.com',
    'Referer': 'https://finance.yahoo.com/',
}

SYMBOLS = {
    'vix':   '^VIX',
    'us10y': '^TNX',
    'us30y': '^TYX',
    'gold':  'GC=F',
    'oil':   'CL=F',
}

def fetch_yahoo(symbol, range_='1y', interval='1d'):
    """從 Yahoo Finance 抓取歷史資料，回傳 [{date, close}, ...]"""
    for host in ['query1', 'query2']:
        url = f'https://{host}.finance.yahoo.com/v8/finance/chart/{symbol}?interval={interval}&range={range_}'
        try:
            session = requests.Session()
            session.headers.update(HEADERS)
            session.get('https://finance.yahoo.com', timeout=8)
            r = session.get(url, timeout=12)
            if r.status_code != 200:
                continue
            result = r.json().get('chart', {}).get('result', [])
            if not result:
                continue
            meta = result[0].get('meta', {})
            timestamps = result[0].get('timestamp', result[0].get('timestamps', []))
            closes = result[0].get('indicators', {}).get('quote', [{}])[0].get('close', [])
            rows = []
            for ts, c in zip(timestamps, closes):
                if c is None:
                    continue
                rows.append({
                    'date': datetime.utcfromtimestamp(ts).strftime('%Y-%m-%d'),
                    'close': round(float(c), 4)
                })
            current = meta.get('regularMarketPrice')
            if rows:
                return rows, current
        except Exception as e:
            print(f'  macro fetch_yahoo 失敗 ({host}/{symbol})：{e}')
    return None, None

def update_macro_data():
    """抓取所有總經指標並存入 db.json"""
    print(f"\n[{datetime.now().strftime('%H:%M:%S')}] 更新總經指標中...")
    data = db.read()
    macro = data.get('macro', {})

    for key, symbol in SYMBOLS.items():
        rows, current = fetch_yahoo(symbol, range_="10y")
        if rows:
            macro[key] = {
                'symbol': symbol,
                'current': current,
                'history': rows,
                'updated': datetime.now().strftime('%Y-%m-%d %H:%M:%S')
            }
            print(f"  {key} ({symbol})：{current}")
        else:
            print(f"  {key} ({symbol})：失敗")

    data['macro'] = macro
    db.write(data)
    print(f"  總經指標更新完成")

# ── API 端點 ──

@bp.route('/')
def get_all():
    data = db.read()
    return jsonify(data.get('macro', {}))

@bp.route('/<key>')
def get_one(key):
    data = db.read()
    macro = data.get('macro', {})
    if key not in macro:
        return jsonify({'error': 'not found'}), 404
    return jsonify(macro[key])

@bp.route('/refresh', methods=['POST'])
def refresh():
    try:
        update_macro_data()
        return jsonify({'ok': True})
    except Exception as e:
        return jsonify({'ok': False, 'error': str(e)}), 500
