"""
modules/futures_data.py
期貨回測數據 API
- 讀取 research/market_data/index/ 的4支指數CSV
- 讀取 research/market_data/futures/ 的標的CSV
- 提供牛熊判斷數據
"""

import os
import csv
from flask import Blueprint, jsonify

futures_data_bp = Blueprint('futures_data', __name__)

# 路徑設定
BASE_DIR     = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INDEX_DIR    = os.path.join(BASE_DIR, 'research', 'market_data', 'index')
FUTURES_DIR  = os.path.join(BASE_DIR, 'research', 'market_data', 'futures')

# 4支指數對應檔名
INDEX_FILES = {
    'GSPC': 'GSPC.csv',
    'IXIC': 'IXIC.csv',
    'SOX':  'SOX.csv',
    'TWII': 'TWII.csv',
}

INDEX_NAMES = {
    'GSPC': 'S&P 500',
    'IXIC': '那斯達克',
    'SOX':  '費城半導體',
    'TWII': '台股加權',
}


def read_csv(filepath):
    """讀取CSV，回傳 [{'date': 'YYYY-MM-DD', 'close': float}, ...]"""
    data = []
    try:
        with open(filepath, 'r', encoding='utf-8') as f:
            reader = csv.DictReader(f)
            for row in reader:
                # 找日期和收盤價欄位（不分大小寫）
                date_key  = next((k for k in row if 'date' in k.lower() or '日期' in k), None)
                close_key = next((k for k in row if k.lower() in ('close', 'adj close') or '收盤' in k), None)
                if not date_key or not close_key:
                    continue
                try:
                    close = float(str(row[close_key]).replace(',', ''))
                    date  = str(row[date_key]).replace('/', '-').strip()[:10]
                    if close > 0:
                        data.append({'date': date, 'close': close})
                except (ValueError, TypeError):
                    continue
        data.sort(key=lambda x: x['date'])
    except Exception as e:
        print(f'[futures_data] 讀取失敗 {filepath}：{e}')
    return data


@futures_data_bp.route('/api/futures_data/futures_list')
def get_futures_list():
    """取得 futures/ 資料夾內所有可用標的"""
    try:
        files = [f for f in os.listdir(FUTURES_DIR) if f.endswith('.csv')]
        result = []
        for f in sorted(files):
            name = f.replace('.csv', '').replace('_', '.')
            result.append({'filename': f, 'label': name})
        return jsonify({'files': result})
    except Exception as e:
        return jsonify({'files': [], 'error': str(e)})


@futures_data_bp.route('/api/futures_data/target/<filename>')
def get_target(filename):
    """取得指定標的的歷史數據"""
    # 安全性：只允許CSV檔名，不允許路徑穿越
    if '..' in filename or '/' in filename or not filename.endswith('.csv'):
        return jsonify({'error': '無效的檔名'}), 400
    filepath = os.path.join(FUTURES_DIR, filename)
    if not os.path.exists(filepath):
        return jsonify({'error': f'找不到檔案：{filename}'}), 404
    data = read_csv(filepath)
    return jsonify({'filename': filename, 'count': len(data), 'data': data})


@futures_data_bp.route('/api/futures_data/indices')
def get_indices():
    """取得4支指數的歷史數據（牛熊判斷用）"""
    result = {}
    for key, filename in INDEX_FILES.items():
        filepath = os.path.join(INDEX_DIR, filename)
        if not os.path.exists(filepath):
            result[key] = {'name': INDEX_NAMES[key], 'count': 0, 'data': [], 'error': '找不到CSV'}
            continue
        data = read_csv(filepath)
        result[key] = {'name': INDEX_NAMES[key], 'count': len(data), 'data': data}
    return jsonify(result)


@futures_data_bp.route('/api/futures_data/bull_bear_history')
def get_bull_bear_history():
    """
    計算每個交易日的牛熊狀態
    條件A：4支指數中2支以上走空（距200日高點跌20% 或 死亡交叉）
    條件B：台灣加權（TWII）收盤跌破200日均線
    任一觸發即為熊市，回傳：{'YYYY-MM-DD': {'state': 'bull'|'bear', 'trigger': 'A'|'B'|null}}
    """
    result = {}
    index_data = {}

    # 載入4支指數
    for key, filename in INDEX_FILES.items():
        filepath = os.path.join(INDEX_DIR, filename)
        if not os.path.exists(filepath):
            continue
        data = read_csv(filepath)
        if len(data) >= 50:
            index_data[key] = data

    if not index_data:
        return jsonify({'error': '找不到指數數據'}), 404

    # 載入TWII（條件B用）
    twii_filepath = os.path.join(INDEX_DIR, 'TWII.csv')
    twii_data = read_csv(twii_filepath) if os.path.exists(twii_filepath) else []
    twii_closes_map = {d['date']: d['close'] for d in twii_data}

    # 取得所有日期
    all_dates = sorted(set(
        d['date'] for series in index_data.values() for d in series
    ))

    for date in all_dates:
        bear_count = 0
        trigger = None

        # 條件A：4支指數中2支以上走空
        for key, series in index_data.items():
            closes = [d['close'] for d in series if d['date'] <= date]
            if len(closes) < 50:
                continue
            current = closes[-1]
            lookback = min(200, len(closes))
            high_200 = max(closes[-lookback:])
            drop = (current - high_200) / high_200
            ma50  = sum(closes[-50:]) / 50
            ma200 = sum(closes[-200:]) / 200 if len(closes) >= 200 else None
            is_bear = False
            if drop <= -0.20:
                is_bear = True
            if ma200 and ma50 < ma200:
                is_bear = True
            if is_bear:
                bear_count += 1

        if bear_count >= 2:
            trigger = 'A'
        else:
            # 條件B：TWII收盤跌破200日均線
            twii_closes = [d['close'] for d in twii_data if d['date'] <= date]
            if len(twii_closes) >= 200:
                twii_ma200 = sum(twii_closes[-200:]) / 200
                if twii_closes[-1] < twii_ma200:
                    trigger = 'B'

        result[date] = {
            'state': 'bear' if trigger else 'bull',
            'trigger': trigger
        }

    return jsonify(result)


# ================================================================
# 即時資料端點（從Yahoo Finance抓取，不依賴CSV）
# ================================================================

import requests as _req
from datetime import datetime as _dt

YAHOO_HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Accept': 'application/json, text/plain, */*',
    'Accept-Language': 'en-US,en;q=0.9',
    'Origin': 'https://finance.yahoo.com',
    'Referer': 'https://finance.yahoo.com/',
}

FUTURES_SYMBOL_MAP = {
    '2330_TW': '2330.TW',
    '2330':    '2330.TW',
}

INDEX_YAHOO_MAP = {
    'GSPC': '^GSPC',
    'IXIC': '^IXIC',
    'SOX':  '^SOX',
    'TWII': '^TWII',
}

def fetch_yahoo_history(symbol, range_='10y', interval='1d'):
    """從Yahoo Finance抓取歷史資料，失敗回傳None"""
    for host in ['query1', 'query2']:
        url = f'https://{host}.finance.yahoo.com/v8/finance/chart/{symbol}?interval={interval}&range={range_}'
        try:
            session = _req.Session()
            session.headers.update(YAHOO_HEADERS)
            session.get('https://finance.yahoo.com', timeout=8)
            r = session.get(url, timeout=15)
            if r.status_code != 200:
                continue
            result = r.json().get('chart', {}).get('result', [])
            if not result:
                continue
            timestamps = result[0].get('timestamp', result[0].get('timestamps', []))
            closes = result[0].get('indicators', {}).get('quote', [{}])[0].get('close', [])
            rows = []
            for ts, c in zip(timestamps, closes):
                if c is None:
                    continue
                rows.append({
                    'date': _dt.utcfromtimestamp(ts).strftime('%Y-%m-%d'),
                    'close': round(float(c), 4)
                })
            if rows:
                return sorted(rows, key=lambda x: x['date'])
        except Exception as e:
            print(f'[futures_data] Yahoo抓取失敗 ({host}/{symbol})：{e}')
    return None


@futures_data_bp.route('/api/futures_data/target_live/<symbol>')
def get_target_live(symbol):
    """先讀本地 CSV 取得完整歷史，再用 Yahoo Finance 補齊最新資料"""
    # 1. 讀本地 CSV
    csv_name = symbol if symbol.endswith('.csv') else symbol + '.csv'
    filepath = os.path.join(FUTURES_DIR, csv_name)
    if not os.path.exists(filepath):
        return jsonify({'error': f'找不到檔案：{csv_name}'}), 404

    csv_data = read_csv(filepath)
    if not csv_data:
        return jsonify({'error': f'CSV 讀取失敗：{csv_name}'}), 404

    # 2. 用 Yahoo Finance 補齊 CSV 最後一筆之後的資料
    last_csv_date = csv_data[-1]['date']
    yahoo_symbol = FUTURES_SYMBOL_MAP.get(symbol, symbol.replace('_', '.'))
    yahoo_data = fetch_yahoo_history(yahoo_symbol, range_='5d')

    # 3. 合併：保留 CSV 全部，加上 Yahoo 中比 CSV 更新的資料
    if yahoo_data:
        new_rows = [r for r in yahoo_data if r['date'] > last_csv_date]
        merged = csv_data + new_rows
        source = 'csv+yahoo'
    else:
        merged = csv_data
        source = 'csv'

    merged.sort(key=lambda x: x['date'])

    return jsonify({
        'symbol': symbol,
        'source': source,
        'count': len(merged),
        'data': merged
    })


@futures_data_bp.route('/api/futures_data/quote/<symbol>')
def get_quote(symbol):
    """
    取得單一標的最新收盤價（輕量端點，供持有部位即時報價用）
    symbol 範例：2330（自動加 .TW）、AAPL
    """
    # 決定 Yahoo 代號
    yahoo_map = {
        '2330': '2330.TW', '2454': '2454.TW', '2317': '2317.TW',
        '3491': '3491.TW', '6274': '6274.TW',
    }
    yahoo_symbol = yahoo_map.get(symbol, FUTURES_SYMBOL_MAP.get(symbol, symbol + '.TW'))

    data = fetch_yahoo_history(yahoo_symbol, range_='5d', interval='1d')
    if not data:
        return jsonify({'error': f'無法取得報價：{symbol}'}), 404

    latest = data[-1]
    return jsonify({
        'symbol':  symbol,
        'yahoo':   yahoo_symbol,
        'date':    latest['date'],
        'price':   latest['close'],
        'source':  'yahoo'
    })


@futures_data_bp.route('/api/futures_data/bull_bear_history_live')
def get_bull_bear_history_live():
    """
    即時計算牛熊歷史（從Yahoo Finance抓取），失敗時降級讀CSV
    """
    index_data = {}

    # 嘗試從Yahoo Finance抓取四大指數
    for key, yahoo_sym in INDEX_YAHOO_MAP.items():
        data = fetch_yahoo_history(yahoo_sym)
        if data and len(data) >= 50:
            index_data[key] = data
            print(f'[futures_data] 即時抓取 {yahoo_sym}：{len(data)}筆')
        else:
            # 降級讀CSV
            filename = INDEX_FILES.get(key)
            if filename:
                filepath = os.path.join(INDEX_DIR, filename)
                if os.path.exists(filepath):
                    csv_data = read_csv(filepath)
                    if len(csv_data) >= 50:
                        index_data[key] = csv_data
                        print(f'[futures_data] CSV降級 {key}：{len(csv_data)}筆')

    if not index_data:
        return jsonify({'error': '找不到指數數據'}), 404

    twii_data = index_data.get('TWII', [])

    # 取得所有日期
    all_dates = sorted(set(
        d['date'] for series in index_data.values() for d in series
    ))

    result = {}
    for date in all_dates:
        bear_count = 0
        trigger = None

        for key, series in index_data.items():
            closes = [d['close'] for d in series if d['date'] <= date]
            if len(closes) < 50:
                continue
            current = closes[-1]
            lookback = min(200, len(closes))
            high_200 = max(closes[-lookback:])
            drop = (current - high_200) / high_200
            ma50  = sum(closes[-50:]) / 50
            ma200 = sum(closes[-200:]) / 200 if len(closes) >= 200 else None
            is_bear = drop <= -0.20 or (ma200 and ma50 < ma200)
            if is_bear:
                bear_count += 1

        if bear_count >= 2:
            trigger = 'A'
        else:
            twii_closes = [d['close'] for d in twii_data if d['date'] <= date]
            if len(twii_closes) >= 200:
                twii_ma200 = sum(twii_closes[-200:]) / 200
                if twii_closes[-1] < twii_ma200:
                    trigger = 'B'

        result[date] = {
            'state': 'bear' if trigger else 'bull',
            'trigger': trigger
        }

    return jsonify(result)
