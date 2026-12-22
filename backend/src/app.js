const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const env = require('./config/env');
const apiRoutes = require('./routes');
const correlationMiddleware = require('./middleware/correlationMiddleware');
const { apiRateLimiter } = require('./middleware/rateLimitMiddleware');
const notFoundHandler = require('./middleware/notFoundHandler');
const errorHandler = require('./middleware/errorHandler');

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 1);

// Request correlation ID + HTTP security headers.
app.use(correlationMiddleware);
app.use(helmet());

// Configure CORS against explicitly allowed frontend origins.
const corsOptions = {
  origin(origin, callback) {
    // Allow non-browser clients (curl, Postman, mobile apps) without Origin header.
    if (!origin) {
      callback(null, true);
      return;
    }

    const normalizedOrigin = origin.replace(/\/+$/, '');
    if (env.allowedOrigins.includes(normalizedOrigin)) {
      callback(null, true);
      return;
    }

    const corsError = new Error(`Origin ${origin} is not allowed by CORS policy.`);
    corsError.statusCode = 403;
    callback(corsError);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-Client-Type'],
};

app.use(cors(corsOptions));
app.use(cookieParser());
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Mount API routes behind global rate limiter.
app.use('/api', apiRateLimiter, apiRoutes);

// Handle unknown routes and centralized errors.
app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
