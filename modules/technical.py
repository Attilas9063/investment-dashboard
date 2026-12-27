import yfinance as yf
from flask import Blueprint, jsonify, request

technical_bp = Blueprint('technical', __name__)


def get_ticker_symbol(symbol, market):
    """取得 yfinance 用的股票代號"""
    if market == 'TW':
        try:
            from modules.fundamental import detect_exchange
            exchange = detect_exchange(symbol)
            if exchange == 'otc':
                return f"{symbol}.TWO"
            else:
                return f"{symbol}.TW"
        except:
            return f"{symbol}.TW"
    else:
        return symbol


@technical_bp.route('/api/technical/<symbol>')
def get_kline(symbol):
    market = request.args.get('market', 'TW')
    ticker_symbol = get_ticker_symbol(symbol, market)

    try:
        ticker = yf.Ticker(ticker_symbol)
        # 抓一年資料，確保 200 日線可正確計算
        df = ticker.history(period='1y')

        if df.empty:
            return jsonify({'error': '查無資料'}), 404

        df = df.reset_index()
        df['Date'] = df['Date'].astype(str).str[:10]

        candles = []
        for _, row in df.iterrows():
            candles.append({
                'time': row['Date'],
                'open': round(float(row['Open']), 2),
                'high': round(float(row['High']), 2),
                'low': round(float(row['Low']), 2),
                'close': round(float(row['Close']), 2),
                'volume': int(row['Volume'])
            })

        return jsonify({'symbol': symbol, 'market': market, 'data': candles})

    except Exception as e:
        return jsonify({'error': str(e)}), 500


@technical_bp.route('/api/technical/holdings')
def get_holdings_list():
    """回傳目前持股清單，供技術面頁面選股用"""
    try:
        from modules.holdings import calc_holdings
        from modules.db import get as db_get
        trades = db_get('trades') or []
        holdings = calc_holdings(trades)
        result = [
            {'symbol': h['symbol'], 'name': h['name'], 'market': h['market']}
            for h in holdings if h['shares'] > 0
        ]
        return jsonify(result)
    except Exception as e:
        return jsonify([])
