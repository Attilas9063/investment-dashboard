# 投資儀表板 Portfolio Tracker

把股票、期貨和總體經濟指標集中在同一個系統。有兩個版本：

- **網頁版（新）**：打開 [attilas9063.github.io/investment-dashboard](https://attilas9063.github.io/investment-dashboard/) 就能用，台股和美股自動更新每日收盤價，交易紀錄只存在自己的瀏覽器。說明見 [web/README.md](web/README.md)。
- **本機版**：在自己的電腦上執行，資料也只存在自己的電腦。以下是本機版的說明。

[![網頁版](images/web.webp)](https://attilas9063.github.io/investment-dashboard/)

> 網頁版的股價是真實收盤價，持股和交易是示範資料。

## 本機版

![市場總覽](images/market.webp)

> 本機版畫面中的數據為測試資料，不是真實行情或資產。

## 功能

| 類別 | 內容 |
|---|---|
| 股票 | 總覽、持股、交易、基本面、技術面、市場總覽、資金異動、資產水位、資金成分、觀察清單、到價提醒 |
| 期貨 | 回測、警示、牛熊判斷、交易紀錄、持有部位、損益統計 |
| 其他 | 總經指標、新聞、Discord 到價通知、深色與淺色介面 |

| 股票 | 期貨 |
|---|---|
| ![股票](images/stock.webp) | ![期貨](images/futures.webp) |
| **策略回測** | **總經指標** |
| ![回測](images/backtest.webp) | ![總經](images/macro.webp) |

## 設計重點

- **一個功能一個模組。** 新增或修改功能時，只動對應的檔案，不影響其他部分。
- **損益算到賣出成本。** 未實現損益會先扣掉預估的手續費和稅，比較接近真正拿得回來的金額。
- **資料留在本機。** 所有紀錄存在 `data/db.json`，不上傳到雲端。

## 分工

需求、架構、功能規劃和測試由 [Attilas](https://attilas9063.github.io) 負責，程式由 AI 協助撰寫。

## 執行方式

需要 Python 3。

```
pip install -r requirements.txt
python main.py
```

瀏覽器會自動打開 `http://localhost:5000`。Windows 安裝好套件後，也可以直接雙擊 `啟動儀表板.bat`。

- 更新股價、總經和新聞需要網路。
- 回測用的歷史價格檔不附在專案裡，放置方式見 `research/market_data/README.txt`。
- 你輸入的紀錄和 Discord Webhook 會存在 `data/db.json`，請不要把使用過的這個檔案上傳到公開的地方。

## 使用的技術

Python（Flask）、HTML、CSS、JavaScript。圖表使用 [TradingView Lightweight Charts™](https://www.tradingview.com/)（Copyright TradingView, Inc.，Apache License 2.0）。

本專案為個人作品，僅供記錄與學習，不構成投資建議。
