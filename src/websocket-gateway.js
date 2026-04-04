const { WebSocketServer } = require('ws');
const { parseCookies } = require('./http-utils');
const { hasPermission } = require('./permissions');

function createTerminalGateway({ server, authService, sessionManager, config, logger }) {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    if (!req.url || !req.url.startsWith('/ws/terminal')) {
      return;
    }

    const cookies = parseCookies(req);
    const auth = authService.authenticateRequest(cookies[config.cookieName]);
    if (!auth) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    req.auth = auth;
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (ws, req) => {
    const { user } = req.auth;
    let bridge = null;
    let attachedSessionId = null;

    const closeTimer = setTimeout(() => {
      if (!bridge) {
        ws.close(4408, 'Attach timeout');
      }
    }, 5000);

    ws.on('message', (rawMessage) => {
      try {
        const message = JSON.parse(String(rawMessage));

        if (!bridge) {
          if (message.type !== 'attach.init') {
            ws.send(JSON.stringify({
              type: 'error',
              code: 'ATTACH_REQUIRED',
              message: 'First message must be attach.init',
            }));
            return;
          }

          const context = requestContextFromUpgrade(req);
          if (!hasPermission(user, 'terminal.connect')) {
            ws.send(JSON.stringify({
              type: 'error',
              code: 'PERMISSION_DENIED',
              message: 'Terminal connect permission is required',
            }));
            ws.close(4403, 'Permission denied');
            return;
          }

          const tokenAccepted = authService.consumeAttachToken({
            userId: user.id,
            terminalSessionId: message.sessionId,
            attachToken: message.attachToken,
            context,
          });

          if (!tokenAccepted) {
            ws.send(JSON.stringify({
              type: 'error',
              code: 'ATTACH_TOKEN_INVALID',
              message: 'Attach token is invalid or expired',
            }));
            ws.close(4403, 'Invalid attach token');
            return;
          }

          attachedSessionId = message.sessionId;
          bridge = sessionManager.openLiveConnection({
            userId: user.id,
            sessionId: message.sessionId,
            cols: message.cols,
            rows: message.rows,
            context,
            onData: (data) => {
              if (ws.readyState === ws.OPEN) {
                ws.send(JSON.stringify({ type: 'terminal.output', data }));
              }
            },
            onExit: () => {
              if (ws.readyState === ws.OPEN) {
                ws.send(JSON.stringify({ type: 'session.exit', exitCode: 0 }));
                ws.close(1000, 'Terminal exited');
              }
            },
            onError: (error) => {
              logger.error('WebSocket bridge error', { error: error.message, sessionId: message.sessionId });
              if (ws.readyState === ws.OPEN) {
                ws.send(JSON.stringify({
                  type: 'error',
                  code: 'BRIDGE_ERROR',
                  message: error.message,
                }));
              }
            },
          });

          clearTimeout(closeTimer);
          ws.send(JSON.stringify({
            type: 'attach.ready',
            sessionId: bridge.session.id,
            state: bridge.session.status,
          }));

          if (bridge.snapshot) {
            ws.send(JSON.stringify({
              type: 'terminal.output',
              data: bridge.snapshot,
            }));
          }

          return;
        }

        if (message.type === 'terminal.input') {
          bridge.writeInput(message.data || '');
          return;
        }

        if (message.type === 'terminal.resize') {
          bridge.resize(message.cols, message.rows);
          return;
        }

        if (message.type === 'client.ping') {
          ws.send(JSON.stringify({ type: 'server.pong' }));
        }
      } catch (error) {
        logger.error('Failed to process WebSocket message', {
          error: error.message,
          sessionId: attachedSessionId,
        });
        if (ws.readyState === ws.OPEN) {
          ws.send(JSON.stringify({
            type: 'error',
            code: 'MESSAGE_INVALID',
            message: error.message,
          }));
        }
      }
    });

    ws.on('close', () => {
      clearTimeout(closeTimer);
      bridge?.close();
    });

    ws.on('error', (error) => {
      logger.error('WebSocket connection error', {
        error: error.message,
        sessionId: attachedSessionId,
      });
      bridge?.close();
    });
  });
}

function requestContextFromUpgrade(req) {
  return {
    ipAddress: req.socket.remoteAddress || '',
    userAgent: req.headers['user-agent'] || '',
  };
}

module.exports = {
  createTerminalGateway,
};
