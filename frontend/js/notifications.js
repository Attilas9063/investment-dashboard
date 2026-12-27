/* notifications.js - 通知頁邏輯 */

function renderNotifications() {
  const list = document.getElementById('notif-list');
  const subtitle = document.getElementById('notif-subtitle');
  if (!list) return;

  const msgs = getNotifications();

  if (msgs.length === 0) {
    list.innerHTML = '<div class="empty-state"><i class="fa-solid fa-bell-slash"></i>尚無通知</div>';
    subtitle.textContent = '系統訊息紀錄';
    return;
  }

  subtitle.textContent = `共 ${msgs.length} 則訊息`;

  list.innerHTML = msgs.map(m => {
    const icons = { ok: '✅', err: '❌', info: 'ℹ️' };
    return `
      <div class="msg-entry ${m.type}">
        <div class="msg-entry-time">${m.time}</div>
        <div class="msg-entry-text">
          <span class="msg-entry-icon">${icons[m.type] || 'ℹ️'}</span>${m.text}
        </div>
      </div>
    `;
  }).join('');
}

function clearNotifications() {
  clearNotificationStore();
  renderNotifications();
  toast('已清除所有通知');
}
