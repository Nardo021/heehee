/**
 * Windows 上由 CREATE_NO_WINDOW 启动时无 TTY，关闭控制台输出，避免在后台模式仍去分配控制台。
 * 需要看日志时：开发机 `npm run client` 或设 HEEHEE_SILENT=0。
 */
const silent =
  process.env.HEEHEE_SILENT === '1' ||
  (process.platform === 'win32' && process.env.HEEHEE_SILENT !== '0' && !process.stdout.isTTY);

function log(...args) {
  if (!silent) {
    // eslint-disable-next-line no-console
    console.log(...args);
  }
}
function err(...args) {
  if (!silent) {
    // eslint-disable-next-line no-console
    console.error(...args);
  }
}

module.exports = { log, err, silent };
