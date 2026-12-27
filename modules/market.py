import yfinance as yf
from flask import Blueprint, jsonify, request
from datetime import datetime, timedelta

market_bp = Blueprint('market', __name__)

INDICES = {
    '^TWII':  {'name': '台股加權', 'region': 'TW'},
    '^GTSM':  {'name': '櫃買指數',  'region': 'TW'},
    '^GSPC':  {'name': 'S&P 500',   'region': 'US'},
    '^IXIC':  {'name': '那斯達克', 'region': 'US'},
    '^SOX':   {'name': '費城半導體', 'region': 'US'},
}

# 牛熊判斷用的4支指數
BULL_BEAR_INDICES = {
    '^GSPC': 'S&P 500',
    '^IXIC': '那斯達克',
    '^SOX':  '費城半導體',
    '^TWII': '台股加權',
}

RANGE_MAP = {
    '1M':  '1mo',
    '3M':  '3mo',
    '6M':  '6mo',
    '1Y':  '1y',
    '3Y':  '3y',
    'YTD': 'ytd',
}

@market_bp.route('/api/market/quotes')
def get_quotes():
    result = []
    for symbol, info in INDICES.items():
        try:
            ticker = yf.Ticker(symbol)
            hist = ticker.history(period='5d')
            if hist.empty or len(hist) < 2:
                continue
            prev_close = float(hist['Close'].iloc[-2])
            current    = float(hist['Close'].iloc[-1])
            change     = current - prev_close
            change_pct = (change / prev_close) * 100
            result.append({
                'symbol':     symbol,
                'name':       info['name'],
                'region':     info['region'],
                'price':      round(current, 2),
                'change':     round(change, 2),
                'change_pct': round(change_pct, 2),
            })
        except Exception as e:
            result.append({
                'symbol':     symbol,
                'name':       info['name'],
                'region':     info['region'],
                'price':      None,
                'change':     None,
                'change_pct': None,
            })
    return jsonify(result)


@market_bp.route('/api/market/history')
def get_history():
    range_key = request.args.get('range', '1M')
    period = RANGE_MAP.get(range_key, '1mo')

    result = {}
    for symbol, info in INDICES.items():
        try:
            ticker = yf.Ticker(symbol)
            if range_key == 'YTD':
                start = datetime(datetime.now().year, 1, 1).strftime('%Y-%m-%d')
                hist = ticker.history(start=start)
            else:
                hist = ticker.history(period=period)
            if hist.empty:
                continue
            base = float(hist['Close'].iloc[0])
            data = []
            for date, row in hist.iterrows():
                data.append({
                    'time':  str(date)[:10],
                    'value': round((float(row['Close']) - base) / base * 100, 2)
                })
            result[symbol] = {'name': info['name'], 'data': data}
        except:
            pass
    return jsonify(result)


@market_bp.route('/api/market/bull_bear')
def get_bull_bear():
    """
    牛熊判斷：4支指數（標普、那斯達克、費半、台股加權）
    每支任一條件觸發即為熊市：
      1. 距200日內高點回落20%以上
      2. 50日MA跌破200日MA（死亡交叉）
    4支中2支以上熊市 → 整體熊市
    """
    results = []
    bear_count = 0

    for symbol, name in BULL_BEAR_INDICES.items():
        try:
            ticker = yf.Ticker(symbol)
            # 抓一年數據，確保有足夠的200日均線計算空間
            hist = ticker.history(period='1y')

            if hist.empty or len(hist) < 50:
                results.append({
                    'symbol': symbol,
                    'name': name,
                    'status': 'unknown',
                    'status_label': '資料不足',
                    'triggers': [],
                    'current_price': None,
                    'high_200d': None,
                    'drop_from_high': None,
                    'ma50': None,
                    'ma200': None,
                })
                continue

            closes = hist['Close'].tolist()
            current_price = float(closes[-1])

            # 計算200日內高點（或所有可用數據的高點）
            lookback = min(200, len(closes))
            high_200d = max(closes[-lookback:])
            drop_from_high = (current_price - high_200d) / high_200d * 100  # 負數代表下跌

            # 計算MA50和MA200
            ma50 = None
            ma200 = None
            if len(closes) >= 50:
                ma50 = sum(closes[-50:]) / 50
            if len(closes) >= 200:
                ma200 = sum(closes[-200:]) / 200

            # 判斷觸發條件
            triggers = []
            is_bear = False

            # 條件1：距200日高點跌超過20%
            if drop_from_high <= -20:
                triggers.append(f'距高點跌{abs(drop_from_high):.1f}%')
                is_bear = True

            # 條件2：死亡交叉（MA50 < MA200）
            if ma50 is not None and ma200 is not None and ma50 < ma200:
                triggers.append(f'死亡交叉 MA50({ma50:.0f}) < MA200({ma200:.0f})')
                is_bear = True

            if is_bear:
                bear_count += 1

            results.append({
                'symbol': symbol,
                'name': name,
                'status': 'bear' if is_bear else 'bull',
                'status_label': '熊市' if is_bear else '牛市',
                'triggers': triggers,
                'current_price': round(current_price, 2),
                'high_200d': round(high_200d, 2),
                'drop_from_high': round(drop_from_high, 2),
                'ma50': round(ma50, 2) if ma50 else None,
                'ma200': round(ma200, 2) if ma200 else None,
            })

        except Exception as e:
            results.append({
                'symbol': symbol,
                'name': name,
                'status': 'unknown',
                'status_label': '載入失敗',
                'triggers': [],
                'current_price': None,
                'high_200d': None,
                'drop_from_high': None,
                'ma50': None,
                'ma200': None,
            })

    # 整體判斷
    overall = 'bear' if bear_count >= 2 else 'bull'
    overall_label = f'熊市（{bear_count}/4 指數走空）' if overall == 'bear' else f'牛市（{bear_count}/4 指數走空）'

    return jsonify({
        'overall': overall,
        'overall_label': overall_label,
        'bear_count': bear_count,
        'indices': results,
    })


@market_bp.route('/api/market/portfolio')
def get_portfolio():
    """取得我的部位歷史（百分比），供走勢對比用"""
    from modules.db import get as db_get
    from modules.cashflow import calc_cash_balance

    range_key = request.args.get('range', '1M')

    now = datetime.now()
    if range_key == 'YTD':
        start_date = datetime(now.year, 1, 1).strftime('%Y-%m-%d')
    elif range_key == '1M':
        start_date = (now - timedelta(days=31)).strftime('%Y-%m-%d')
    elif range_key == '3M':
        start_date = (now - timedelta(days=92)).strftime('%Y-%m-%d')
    elif range_key == '6M':
        start_date = (now - timedelta(days=183)).strftime('%Y-%m-%d')
    elif range_key == '1Y':
        start_date = (now - timedelta(days=365)).strftime('%Y-%m-%d')
    elif range_key == '3Y':
        start_date = (now - timedelta(days=365*3)).strftime('%Y-%m-%d')
    else:
        start_date = (now - timedelta(days=31)).strftime('%Y-%m-%d')

    try:
        data = db_get('snapshots') or []
        usd_rate = float((db_get('settings') or {}).get('usdRate', 32))

        snapshots = sorted(
            [s for s in data if s['date'] >= start_date],
            key=lambda x: x['date']
        )

        if len(snapshots) < 2:
            return jsonify({'data': [], 'current': None, 'change_pct': None})

        def total(s):
            return s.get('tw', 0) + s.get('us', 0) * usd_rate + s.get('cash', 0) + s.get('other', 0)

        base = total(snapshots[0])
        if base == 0:
            return jsonify({'data': [], 'current': None, 'change_pct': None})

        result = []
        for s in snapshots:
            result.append({
                'time':  s['date'],
                'value': round((total(s) - base) / base * 100, 2)
            })

        current_val = total(snapshots[-1])
        change_pct  = round((current_val - base) / base * 100, 2)

        return jsonify({
            'data':       result,
            'current':    round(current_val, 0),
            'change_pct': change_pct,
        })

    except Exception as e:
        return jsonify({'data': [], 'current': None, 'change_pct': None})
