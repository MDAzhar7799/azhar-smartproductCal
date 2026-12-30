const winston = require('winston');
const path = require('path');

const { combine, timestamp, errors, json, colorize, simple } = winston.format;

const isServerless = Boolean(process.env.VERCEL);

const transports = isServerless
  ? [
      new winston.transports.Console({
        format: combine(timestamp(), json()),
      }),
    ]
  : [
      new winston.transports.File({
        filename: path.join(__dirname, '../../logs/error.log'),
        level: 'error',
        maxsize: 10 * 1024 * 1024, // 10 MB
        maxFiles: 5,
        tailable: true,
      }),
      new winston.transports.File({
        filename: path.join(__dirname, '../../logs/combined.log'),
        maxsize: 10 * 1024 * 1024,
        maxFiles: 10,
        tailable: true,
      }),
    ];

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: combine(timestamp(), errors({ stack: true }), json()),
  defaultMeta: { service: 'smartshop-api' },
  transports,
});

// Console transport in non-production (when not already added for serverless)
if (!isServerless && process.env.NODE_ENV !== 'production') {
  logger.add(new winston.transports.Console({
    format: combine(colorize(), simple()),
  }));
}

module.exports = logger;
