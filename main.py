"""
投資儀表板 - 啟動器
執行方式：python main.py
"""

import webbrowser
import threading
import time
import schedule
from datetime import datetime
from flask import Flask, send_from_directory
from modules import trades, holdings, cashflow, assets, settings, fundamental
from modules.technical import technical_bp
from modules.market import market_bp
from modules.futures_data import futures_data_bp
from modules.alerts import bp as alerts_bp
from modules.futures_trades import bp as futures_trades_bp
from modules.macro import bp as macro_bp
from modules.watchlist import bp as watchlist_bp
from modules.news import bp as news_bp
from modules.holdings import fetch_tw_price, fetch_us_price, calc_holdings
from modules.fundamental import auto_update_fundamentals
from modules.macro import update_macro_data
from modules import db

app = Flask(__name__, static_folder='frontend')

# ── 註冊各模組 Blueprint ──
app.register_blueprint(trades.bp)
app.register_blueprint(holdings.bp)
app.register_blueprint(cashflow.bp)
app.register_blueprint(assets.bp)
app.register_blueprint(settings.bp)
app.register_blueprint(fundamental.bp)
app.register_blueprint(technical_bp)
app.register_blueprint(market_bp)
app.register_blueprint(futures_data_bp)
app.register_blueprint(alerts_bp)
app.register_blueprint(futures_trades_bp)
app.register_blueprint(macro_bp)
app.register_blueprint(watchlist_bp)
app.register_blueprint(news_bp)

# ── 前端頁面路由 ──
@app.route('/')
def index():
    return send_from_directory('frontend', 'index.html')

@app.route('/pages/<path:filename>')
def pages(filename):
    return send_from_directory('frontend/pages', filename)

@app.route('/css/<path:filename>')
def css(filename):
    return send_from_directory('frontend/css', filename)

@app.route('/js/<path:filename>')
def js(filename):
    return send_from_directory('frontend/js', filename)

# ── 自動股價更新 ──
def auto_update_prices():
    print(f"\n[{datetime.now().strftime('%H:%M:%S')}] 自動更新股價中...")
    data = db.read()
    trades_data = data.get('trades', [])
    holding_list = calc_holdings(trades_data)
    succeeded = []
    failed = []
    for h in holding_list:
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
    print(f"  成功：{', '.join(succeeded) or '無'}")
    if failed:
        print(f"  失敗：{', '.join(failed)}")
    print(f"  完成時間：{datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")

def run_schedule():
    schedule.every().day.at("06:00").do(auto_update_prices)
    schedule.every().day.at("15:00").do(auto_update_prices)
    schedule.every().day.at("06:30").do(update_macro_data)
    schedule.every(5).minutes.do(run_alert_check)
    while True:
        schedule.run_pending()
        time.sleep(30)

def run_alert_check():
    try:
        from modules.alerts import check_alerts
        check_alerts()
    except Exception as e:
        print(f'  到價通知檢查失敗：{e}')

# ── 自動開啟瀏覽器 ──
def open_browser():
    time.sleep(1)
    webbrowser.open('http://localhost:5000')

# ── 啟動時更新股價 ──
def startup_update():
    time.sleep(2)
    print("\n[啟動] 正在更新股價...")
    auto_update_prices()
    # 股價更新完後自動記錄今日資產快照
    try:
        from modules.cashflow import calc_cash_balance
        data = db.read()
        prices = data.get('prices', {})
        rate = float(data.get('settings', {}).get('usdRate', 32))
        holding_list = calc_holdings(data.get('trades', []))
        tw_val = us_val_usd = 0.0
        for h in holding_list:
            k = h['market'] + '_' + h['symbol']
            cur = prices.get(k, h['avgPrice'])
            if h['market'] == 'TW':
                tw_val += h['shares'] * cur
            else:
                us_val_usd += h['shares'] * cur
        cash = calc_cash_balance(data)
        today_str = datetime.now().strftime('%Y-%m-%d')
        data['snapshots'] = [s for s in data.get('snapshots', []) if s['date'] != today_str]
        data['snapshots'].append({
            'date': today_str,
            'tw': round(tw_val, 0),
            'us': round(us_val_usd, 2),
            'cash': round(cash, 0),
            'other': 0.0,
            'note': '自動快照'
        })
        db.write(data)
        print(f"  自動快照完成：{today_str}")
    except Exception as e:
        print(f"  自動快照失敗：{e}")
    # 自動更新匯率
    try:
        import requests as req
        url = 'https://query1.finance.yahoo.com/v8/finance/chart/USDTWD=X?interval=1d&range=5d'
        headers = {'User-Agent': 'Mozilla/5.0'}
        r = req.get(url, headers=headers, timeout=8)
        price = r.json().get('chart', {}).get('result', [{}])[0].get('meta', {}).get('regularMarketPrice')
        if price:
            data = db.read()
            s = data.get('settings', {})
            s['usdRate'] = round(float(price), 2)
            data['settings'] = s
            db.write(data)
            print(f"  匯率更新完成：1 USD = {round(float(price), 2)} TWD")
        else:
            print("  匯率更新失敗：無法取得價格")
    except Exception as e:
        print(f"  匯率更新失敗：{e}")
# ── 啟動時更新基本面資料（營收/EPS，獨立執行）──
def startup_fundamental_update():
    time.sleep(4)  # 等股價更新開始後再執行，避免同時搶資源
    print("\n[啟動] 正在更新基本面資料（月營收/季EPS）...")
    auto_update_fundamentals()

def startup_macro_update():
    time.sleep(6)
    print("\n[啟動] 正在更新總經指標...")
    update_macro_data()

if __name__ == '__main__':
    print("="*40)
    print("  投資儀表板啟動中...")
    print("  瀏覽器將自動開啟")
    print("  手動開啟：http://localhost:5000")
    print("  股價自動更新：每天 06:00 / 15:00")
    print("  啟動時自動更新一次（股價+基本面）")
    print("  關閉：在此視窗按 Ctrl+C")
    print("="*40)
    threading.Thread(target=open_browser, daemon=True).start()
    threading.Thread(target=run_schedule, daemon=True).start()
    threading.Thread(target=startup_update, daemon=True).start()
    threading.Thread(target=startup_fundamental_update, daemon=True).start()
    threading.Thread(target=startup_macro_update, daemon=True).start()
    app.run(host='localhost', port=5000, debug=False)
