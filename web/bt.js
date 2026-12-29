/* bt.js：回測計算核心，取自原程式 futures_backtest.js，只把讀欄位改成讀參數 */
function btFmt(n) {
  const a = Math.abs(n);
  return a >= 1e8 ? (n / 1e8).toFixed(2) + '億' : a >= 1e4 ? (n / 1e4).toFixed(1) + '萬' : n.toFixed(0);
}
function btRun(data, p) {
  if (!data || data.length < 70) return { error: '數據不足' };

  const startDateVal = p.startDate;
  const endDateVal = p.endDate;
  let filteredData = data;
  if (startDateVal) filteredData = filteredData.filter((d) => d.date >= startDateVal);
  if (endDateVal) filteredData = filteredData.filter((d) => d.date <= endDateVal);
  if (filteredData.length < 70) {
    return { error: '區間內數據不足（至少需要70個交易日）。' };
  }

  const capital0 = p.capital;
  const initLots = p.initLots;
  const lotSize = p.lotSize;
  const initMR = p.initMarginRate / 100;
  const maintMR = p.maintMarginRate / 100;
  const bullCutSteps = p.bullCut;
  const bearCutSteps = p.bearCut;

  const bullLeverageLimit = p.bullLeverageLimit;
  const bearLeverageLimit = p.bearLeverageLimit;

  // 牛熊參數
  const bullAddSteps = p.bullAdd;
  const bearAddSteps = p.bearAdd;
  const bbHistory = p.bb || {};

  const bullHbSteps = p.bullHb;
  const bearHbSteps = p.bearHb;
  const feePerLot = p.feePerLot;
  const taxRate = p.taxRate / 100000;
  const delev1Steps = p.delev1;
  const delev2Steps = p.delev2;

  function getDayParams(date) {
    const entry = bbHistory[date];
    const state = entry ? entry.state || entry : 'bull';
    const trigger = entry ? entry.trigger || null : null;
    return {
      addSteps: state === 'bear' ? bearAddSteps : bullAddSteps,
      leverageLimit: state === 'bear' ? bearLeverageLimit : bullLeverageLimit,
      cutSteps: state === 'bear' ? bearCutSteps : bullCutSteps,
      hbSteps: state === 'bear' ? bearHbSteps : bullHbSteps,
      state,
      trigger,
    };
  }

  const mas = filteredData.map((_, i) => {
    if (i < 59) return null;
    let sum = 0;
    for (let k = i - 59; k <= i; k++) sum += filteredData[k].close;
    return sum / 60;
  });

  let lots = 0,
    avgCost = 0,
    cash = capital0,
    prevClose = 0;
  let cutTriggeredArr = [];
  let hbLastTriggered = [];
  let addLastTriggered = [];
  let entryDayIdx = -9999; // 最近一次建倉的日期索引（用於豁免期）
  let maTrendUpDays = 0; // 季線連續向上天數（用於空倉重新建倉判斷）
  let prevMaValue = null; // 前一天的季線值
  let prevDayState = 'bull'; // 前一天的牛熊狀態
  let bearSwitchReduceDone = false; // 本次熊市切換是否已執行強制減倉 // 每個高乖離條件上次觸發的日期索引
  const pureProfitRate = p.pureProfitPct / 100;
  const exemptDays = p.exemptDays;
  let pureProfit = 0; // 純利區累計金額（只進不出） // 每天動態從dayP.cutSteps長度初始化
  const equityCurve = [],
    trades = [];
  let marginCalls = 0,
    maxDrawdown = 0,
    peakCash = capital0;

  const initMarginPerLot = (p) => p * lotSize * initMR;
  const maintMarginPerLot = (p) => p * lotSize * maintMR;
  const totalMaintMargin = (p, n) => maintMarginPerLot(p) * n;
  const calcLots = (pct, n) => Math.max(1, Math.ceil(n * pct));

  let started = false;

  for (let i = 0; i < filteredData.length; i++) {
    const { date, close } = filteredData[i];
    const ma = mas[i];

    if (!started && i >= 59) {
      // 等待季線連續5天向上才建倉
      if (ma && prevMaValue !== null) {
        if (ma > prevMaValue) maTrendUpDays++;
        else maTrendUpDays = 0;
      }
      prevMaValue = ma;

      // 建倉條件：季線連續5天向上 + 股價在季線上方
      const canEnter = ma && close > ma && maTrendUpDays >= 5;
      if (!canEnter) {
        equityCurve.push({ date, equity: cash, lots: 0, price: close, ma });
        continue;
      }

      // 1倍槓桿建倉口數
      const onexLots = Math.floor(cash / (close * lotSize));
      lots = Math.max(1, onexLots);
      if (lots === 0) {
        equityCurve.push({ date, equity: cash, lots, price: close, ma });
        continue;
      }
      const buyCost0 = (feePerLot + close * lotSize * taxRate) * lots;
      cash -= buyCost0;
      avgCost = close;
      prevClose = close;
      started = true;
      entryDayIdx = i; // 記錄建倉日期索引（豁免期起點）
      cutTriggeredArr = [];
      hbLastTriggered = [];
      addLastTriggered = [];
      trades.push({
        date,
        action: 'BUY',
        price: close,
        lots,
        avgCost,
        equity: cash,
        pureProfitSnap: pureProfit,
        maint: totalMaintMargin(close, lots),
        lev: cash > 0 ? (close * lotSize * lots) / cash : 0,
        note: `初始建倉 ${lots}口 @${close.toFixed(0)}（1倍槓桿，季線連續${maTrendUpDays}天向上，手續費+稅${btFmt(buyCost0)}）`,
      });
      equityCurve.push({ date, equity: cash, lots, price: close, ma });
      continue;
    }
    if (!started) {
      equityCurve.push({ date, equity: capital0, lots: 0, price: close, ma });
      continue;
    }

    if (lots > 0 && prevClose > 0) cash += (close - prevClose) * lots * lotSize;
    prevClose = close;

    // 季線趨勢追蹤（空倉重新建倉用）
    if (ma && prevMaValue !== null) {
      if (ma > prevMaValue) maTrendUpDays++;
      else maTrendUpDays = 0;
    }
    prevMaValue = ma;

    // 空倉重新建倉（清倉後）
    if (lots === 0 && started && ma && close > ma && maTrendUpDays >= 5) {
      const onexLots = Math.floor(cash / (close * lotSize));
      if (onexLots >= 1) {
        const rebuyCost = (feePerLot + close * lotSize * taxRate) * onexLots;
        cash -= rebuyCost;
        lots = onexLots;
        avgCost = close;
        entryDayIdx = i;
        cutTriggeredArr = [];
        hbLastTriggered = [];
        addLastTriggered = [];
        trades.push({
          date,
          action: 'BUY',
          price: close,
          lots,
          avgCost,
          equity: cash,
          pureProfitSnap: pureProfit,
          maint: totalMaintMargin(close, lots),
          lev: cash > 0 ? (close * lotSize * lots) / cash : 0,
          note: `重新建倉 ${lots}口 @${close.toFixed(0)}（1倍槓桿，季線連續${maTrendUpDays}天向上，手續費+稅${btFmt(rebuyCost)}）`,
        });
      }
    }

    const maint = totalMaintMargin(close, lots);
    if (lots > 0 && cash < maint) {
      marginCalls++;
      trades.push({
        date,
        action: 'MARGIN',
        price: close,
        lots,
        avgCost,
        equity: cash,
        pureProfitSnap: pureProfit,
        maint,
        lev: cash > 0 ? (close * lotSize * lots) / cash : 0,
        note: ` 追繳！現金${btFmt(cash)} < 維持保證金${btFmt(maint)}，強制減倉`,
      });
      const surviveLots = Math.floor(cash / maintMarginPerLot(close));
      if (surviveLots <= 0) {
        trades.push({
          date,
          action: 'SELL',
          price: close,
          lots: 0,
          avgCost,
          equity: cash,
          pureProfitSnap: pureProfit,
          maint: 0,
          lev: 0,
          note: `強制全平倉`,
          pnl: (close - avgCost) * lots * lotSize,
        });
        lots = 0;
      } else {
        const reduce = lots - surviveLots;
        trades.push({
          date,
          action: 'REDUCE',
          price: close,
          lots: surviveLots,
          avgCost,
          equity: cash,
          pureProfitSnap: pureProfit,
          maint: totalMaintMargin(close, surviveLots),
          lev: cash > 0 ? (close * lotSize * surviveLots) / cash : 0,
          note: `強制減至${surviveLots}口`,
          pnl: (close - avgCost) * reduce * lotSize,
        });
        lots = surviveLots;
      }
    }

    // 取得當日牛熊參數
    const dayP = getDayParams(date);

    // 動態口數上限
    const maxLots = Math.max(initLots, Math.floor((cash * dayP.leverageLimit) / (close * lotSize)));

    // 豁免期判斷
    const inExempt = i - entryDayIdx < exemptDays;

    // 同步cutTriggeredArr長度
    if (cutTriggeredArr.length !== dayP.cutSteps.length) {
      cutTriggeredArr = new Array(dayP.cutSteps.length).fill(false);
    }
    for (let si = 0; si < dayP.cutSteps.length; si++) {
      const step = dayP.cutSteps[si];
      if (!inExempt && !cutTriggeredArr[si] && lots > 0 && avgCost > 0 && close < avgCost * (1 - step.trigger)) {
        const canReduce = Math.min(calcLots(step.pct, lots), lots - 1);
        if (canReduce > 0) {
          const pnl = (close - avgCost) * canReduce * lotSize;
          if (pnl > 0) {
            pureProfit += pnl * pureProfitRate;
            cash -= pnl * pureProfitRate;
          }
          lots -= canReduce;
          cutTriggeredArr[si] = true;
          const cutNote =
            lots === 0
              ? `跌幅-${(step.trigger * 100).toFixed(0)}%清倉（持倉${(step.pct * 100).toFixed(0)}%）`
              : `跌幅-${(step.trigger * 100).toFixed(0)}%減碼 ${canReduce}口（持倉${(step.pct * 100).toFixed(0)}%）`;
          const cutFee = (feePerLot + close * lotSize * taxRate) * canReduce;
          cash -= cutFee;
          trades.push({
            date,
            action: 'REDUCE',
            price: close,
            lots,
            avgCost,
            equity: cash,
            pureProfitSnap: pureProfit,
            maint: totalMaintMargin(close, lots),
            lev: cash > 0 ? (close * lotSize * lots) / cash : 0,
            note: cutNote + `${pnl > 0 ? ' 純利+' + btFmt(pnl * pureProfitRate) : ''}（手續費+稅${btFmt(cutFee)}）`,
            pnl,
          });
          if (lots === 0) {
            maTrendUpDays = 0;
          } // 清倉後重置季線趨勢計數
        }
      }
    }

    if (close > avgCost) {
      cutTriggeredArr = cutTriggeredArr.map(() => false);
    }
    // 牛熊切換時重置追蹤陣列長度
    if (hbLastTriggered.length !== dayP.hbSteps.length) {
      hbLastTriggered = new Array(dayP.hbSteps.length).fill(-9999);
    }
    if (addLastTriggered.length !== dayP.addSteps.length) {
      addLastTriggered = new Array(dayP.addSteps.length).fill(-9999);
    }

    // ── 熊市切換強制減倉（牛→熊當天，隔交易日執行）──
    const currentState = dayP.state;
    if (prevDayState === 'bull' && currentState === 'bear') {
      // 剛切換到熊市，標記需要強制減倉
      bearSwitchReduceDone = false;
    }
    if (currentState === 'bear' && !bearSwitchReduceDone && prevDayState === 'bear' && lots > 0) {
      // 熊市切換後第一個交易日，強制減倉50%
      const forceReduce = Math.max(1, Math.ceil(lots * 0.5));
      const canReduce = Math.min(forceReduce, lots - 1);
      if (canReduce > 0) {
        const pnl = (close - avgCost) * canReduce * lotSize;
        if (pnl > 0) {
          pureProfit += pnl * pureProfitRate;
          cash -= pnl * pureProfitRate;
        }
        lots -= canReduce;
        bearSwitchReduceDone = true;
        const triggerLabel = dayP.trigger === 'B' ? 'TWII跌破200MA' : '指數走空';
        const bearFee = (feePerLot + close * lotSize * taxRate) * canReduce;
        cash -= bearFee;
        trades.push({
          date,
          action: 'REDUCE',
          price: close,
          lots,
          avgCost,
          equity: cash,
          pureProfitSnap: pureProfit,
          maint: totalMaintMargin(close, lots),
          lev: cash > 0 ? (close * lotSize * lots) / cash : 0,
          note: `進入熊市（${triggerLabel}）強制減倉50%，減${canReduce}口${pnl > 0 ? ' 純利+' + btFmt(pnl * pureProfitRate) : ''}（手續費+稅${btFmt(bearFee)}）`,
          pnl,
        });
      }
    }
    // 回到牛市時重置旗標
    if (currentState === 'bull') {
      bearSwitchReduceDone = false;
    }
    prevDayState = currentState;

    // 高乖離階梯減碼（同天只執行門檻最高的條件，豁免期內不觸發）
    if (!inExempt && ma && lots > 1) {
      const bias = (close - ma) / ma;
      const hbSteps = dayP.hbSteps;
      if (hbLastTriggered.length !== hbSteps.length) {
        hbLastTriggered = new Array(hbSteps.length).fill(-9999);
      }
      // 找出同天所有滿足條件的步驟，只執行trigger最大（最難觸發）的那個
      let bestHbStep = null,
        bestHbIdx = -1;
      for (let hi = 0; hi < hbSteps.length; hi++) {
        const step = hbSteps[hi];
        const daysSinceLast = i - hbLastTriggered[hi];
        if (bias >= step.trigger && daysSinceLast >= step.interval) {
          if (bestHbStep === null || step.trigger > bestHbStep.trigger) {
            bestHbStep = step;
            bestHbIdx = hi;
          }
        }
      }
      if (bestHbStep && bestHbIdx >= 0 && lots > 1) {
        const canReduce = Math.min(calcLots(bestHbStep.pct, lots), lots - 1);
        if (canReduce > 0) {
          const pnl = (close - avgCost) * canReduce * lotSize;
          if (pnl > 0) {
            pureProfit += pnl * pureProfitRate;
            cash -= pnl * pureProfitRate;
          }
          lots -= canReduce;
          hbLastTriggered[bestHbIdx] = i;
          const hbFee = (feePerLot + close * lotSize * taxRate) * canReduce;
          cash -= hbFee;
          trades.push({
            date,
            action: 'REDUCE',
            price: close,
            lots,
            avgCost,
            equity: cash,
            pureProfitSnap: pureProfit,
            maint: totalMaintMargin(close, lots),
            lev: cash > 0 ? (close * lotSize * lots) / cash : 0,
            note: `正乖離${(bias * 100).toFixed(1)}%減碼 ${canReduce}口（門檻${(bestHbStep.trigger * 100).toFixed(0)}%，間隔${bestHbStep.interval}天）${pnl > 0 ? ' 純利+' + btFmt(pnl * pureProfitRate) : ''}（手續費+稅${btFmt(hbFee)}）`,
            pnl,
          });
        }
      }
    }

    // 加碼階梯（可重複觸發，依間隔天數控制，同天只執行最難觸發的條件）
    if (ma && close > ma && lots < maxLots) {
      const bias = (close - ma) / ma;
      const addSteps = dayP.addSteps;
      // 同步addLastTriggered長度
      if (addLastTriggered.length !== addSteps.length) {
        addLastTriggered = new Array(addSteps.length).fill(-9999);
      }
      // 找出同天所有滿足條件的步驟，只執行trigger最小（最難觸發）的那個
      let bestStep = null,
        bestIdx = -1;
      for (let ai = 0; ai < addSteps.length; ai++) {
        const step = addSteps[ai];
        const daysSinceLast = i - addLastTriggered[ai];
        if (bias <= step.trigger && daysSinceLast >= step.interval) {
          if (bestStep === null || step.trigger < bestStep.trigger) {
            bestStep = step;
            bestIdx = ai;
          }
        }
      }
      if (bestStep && bestIdx >= 0) {
        const rawWant = calcLots(bestStep.pct, lots);
        const want = Math.min(rawWant, maxLots - lots);
        if (want > 0) {
          const newMaint = totalMaintMargin(close, lots + want);
          const newLeverage = (close * lotSize * (lots + want)) / cash;
          if (cash > newMaint * 1.5 && newLeverage <= dayP.leverageLimit) {
            const newAvgCost = (avgCost * lots + close * want) / (lots + want);
            lots += want;
            avgCost = newAvgCost;
            addLastTriggered[bestIdx] = i;
            const addFee = (feePerLot + close * lotSize * taxRate) * want;
            cash -= addFee;
            trades.push({
              date,
              action: 'ADD',
              price: close,
              lots,
              avgCost,
              equity: cash,
              pureProfitSnap: pureProfit,
              maint: totalMaintMargin(close, lots),
              lev: cash > 0 ? (close * lotSize * lots) / cash : 0,
              note: `加碼 ${want}口（乖離${(bias * 100).toFixed(1)}%≤${(bestStep.trigger * 100).toFixed(0)}%，間隔${bestStep.interval}天，持倉${(bestStep.pct * 100).toFixed(0)}%，槓桿${newLeverage.toFixed(2)}x，${dayP.state === 'bear' ? '熊市' : '牛市'}，手續費+稅${btFmt(addFee)}）`,
            });
          }
        }
      }
    }

    // ── 去槓桿條件判斷 ──
    if (ma && lots > 0) {
      const bias = (close - ma) / ma;

      // 條件一：快速觸發（跌破季線下方X%）
      for (const s of delev1Steps) {
        if (bias <= -s.threshold) {
          const targetLots = Math.max(1, Math.floor(cash / (close * lotSize)));
          if (lots > targetLots) {
            const reduce = lots - targetLots;
            const pnl = (close - avgCost) * reduce * lotSize;
            if (pnl > 0) {
              pureProfit += pnl * pureProfitRate;
              cash -= pnl * pureProfitRate;
            }
            const d1Fee = (feePerLot + close * lotSize * taxRate) * reduce;
            cash -= d1Fee;
            lots = targetLots;
            trades.push({
              date,
              action: 'REDUCE',
              price: close,
              lots,
              avgCost,
              equity: cash,
              pureProfitSnap: pureProfit,
              maint: totalMaintMargin(close, lots),
              lev: cash > 0 ? (close * lotSize * lots) / cash : 0,
              note: `去槓桿（跌破季線下方${(s.threshold * 100).toFixed(0)}%）減至${lots}口（1.0倍）${pnl > 0 ? ' 純利+' + btFmt(pnl * pureProfitRate) : ''}（手續費+稅${btFmt(d1Fee)}）`,
              pnl,
            });
          }
          break;
        }
      }

      // 條件二：緩跌觸發
      for (const s of delev2Steps) {
        if (bias < 0 && bias >= -s.range) {
          let daysInZone = 0;
          let zoneHigh = -Infinity,
            zoneLow = Infinity;
          for (let k = i; k >= 0 && daysInZone < s.days; k--) {
            const kb = (filteredData[k].close - mas[k]) / mas[k];
            if (mas[k] && kb < 0 && kb >= -s.range) {
              daysInZone++;
              if (filteredData[k].close > zoneHigh) zoneHigh = filteredData[k].close;
              if (filteredData[k].close < zoneLow) zoneLow = filteredData[k].close;
            } else {
              break;
            }
          }
          if (daysInZone >= s.days) {
            const midLine = (zoneHigh + zoneLow) / 2;
            if (close <= midLine) {
              const targetLots = Math.max(1, Math.floor(cash / (close * lotSize)));
              if (lots > targetLots) {
                const reduce = lots - targetLots;
                const pnl = (close - avgCost) * reduce * lotSize;
                if (pnl > 0) {
                  pureProfit += pnl * pureProfitRate;
                  cash -= pnl * pureProfitRate;
                }
                const d2Fee = (feePerLot + close * lotSize * taxRate) * reduce;
                cash -= d2Fee;
                lots = targetLots;
                trades.push({
                  date,
                  action: 'REDUCE',
                  price: close,
                  lots,
                  avgCost,
                  equity: cash,
                  pureProfitSnap: pureProfit,
                  maint: totalMaintMargin(close, lots),
                  lev: cash > 0 ? (close * lotSize * lots) / cash : 0,
                  note: `去槓桿（緩跌${s.days}天，收盤${close.toFixed(0)}≤中線${midLine.toFixed(0)}）減至${lots}口（1.0倍）${pnl > 0 ? ' 純利+' + btFmt(pnl * pureProfitRate) : ''}（手續費+稅${btFmt(d2Fee)}）`,
                  pnl,
                });
              }
            }
          }
        }
      }
    }

    if (cash > peakCash) peakCash = cash;
    const dd = peakCash > 0 ? (peakCash - cash) / peakCash : 0;
    if (dd > maxDrawdown) maxDrawdown = dd;
    equityCurve.push({ date, equity: cash, lots, price: close, ma });
  }

  const lastPrice = filteredData[filteredData.length - 1].close;
  const finalEquity = cash;
  const totalReturn = (finalEquity - capital0) / capital0;
  const years = (new Date(filteredData[filteredData.length - 1].date) - new Date(filteredData[59].date)) / (365.25 * 86400000);
  const cagr = years > 0 ? Math.pow(Math.max(finalEquity / capital0, 0.0001), 1 / years) - 1 : 0;

  const yearlyMap = {};
  equityCurve.forEach((c) => {
    const y = c.date.slice(0, 4);
    if (!yearlyMap[y]) yearlyMap[y] = { start: c.equity, end: c.equity };
    yearlyMap[y].end = c.equity;
  });
  const yearlyReturns = Object.entries(yearlyMap).map(([y, v]) => ({ year: y, ret: (v.end - v.start) / Math.abs(v.start) }));

  const ddThreshold = p.ddThreshold / 100;
  const drawdownEvents = [];
  let ddPeak = equityCurve[0]?.equity || capital0,
    ddPeakDate = equityCurve[0]?.date || '';
  let inDrawdown = false,
    ddStart = null,
    ddStartEquity = 0;
  for (const c of equityCurve) {
    if (c.equity > ddPeak) {
      if (inDrawdown && ddStart) {
        const dep = (ddPeak - ddStartEquity) / ddPeak;
        if (dep >= ddThreshold)
          drawdownEvents.push({
            peakDate: ddPeakDate,
            peakEquity: ddPeak,
            troughDate: ddStart.date,
            troughEquity: ddStartEquity,
            depth: dep,
            days: Math.round((new Date(ddStart.date) - new Date(ddPeakDate)) / 86400000),
          });
      }
      ddPeak = c.equity;
      ddPeakDate = c.date;
      inDrawdown = false;
      ddStart = null;
    } else {
      const dd2 = (ddPeak - c.equity) / ddPeak;
      if (!inDrawdown || c.equity < (ddStart?.equity || Infinity)) {
        inDrawdown = true;
        ddStart = { date: c.date, equity: c.equity };
        ddStartEquity = c.equity;
      }
    }
  }
  if (inDrawdown && ddStart) {
    const dep = (ddPeak - ddStartEquity) / ddPeak;
    if (dep >= ddThreshold)
      drawdownEvents.push({
        peakDate: ddPeakDate,
        peakEquity: ddPeak,
        troughDate: ddStart.date,
        troughEquity: ddStartEquity,
        depth: dep,
        days: Math.round((new Date(ddStart.date) - new Date(ddPeakDate)) / 86400000),
      });
  }

  return {
    equityCurve,
    trades,
    marginCalls,
    maxDrawdown,
    totalReturn,
    finalEquity,
    capital0,
    lots,
    lastPrice,
    avgCost,
    lotSize,
    cagr,
    yearlyReturns,
    drawdownEvents,
    pureProfit,
  };
}
