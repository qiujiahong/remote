function createLogger(level = 'info') {
  const levels = ['debug', 'info', 'warn', 'error'];
  const threshold = levels.indexOf(level);

  function writeLog(logLevel, message, metadata = {}) {
    if (levels.indexOf(logLevel) < threshold) {
      return;
    }

    const entry = {
      timestamp: new Date().toISOString(),
      level: logLevel,
      message,
      ...metadata,
    };

    const serialized = JSON.stringify(entry);
    if (logLevel === 'error') {
      console.error(serialized);
      return;
    }

    console.log(serialized);
  }

  return {
    debug: (message, metadata) => writeLog('debug', message, metadata),
    info: (message, metadata) => writeLog('info', message, metadata),
    warn: (message, metadata) => writeLog('warn', message, metadata),
    error: (message, metadata) => writeLog('error', message, metadata),
  };
}

module.exports = {
  createLogger,
};
