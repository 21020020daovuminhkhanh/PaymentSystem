const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';

function verifyToken(req, res, next) {
  try {

    const authHeader = req.headers.authorization;

    if (!authHeader) {
      return res.status(401).json({
        message: 'No token provided',
      });
    }

    //
    // Format:
    // Bearer eyJhbGc...
    //
    const [scheme, token] = authHeader.split(' ');

    if (scheme !== 'Bearer' || !token) {
      return res.status(401).json({
        message: 'Invalid authorization header',
      });
    }

    const decoded = jwt.verify(token, JWT_SECRET);

    //
    // Save user info to request
    //
    req.user = decoded;

    next();

  } catch (err) {

    return res.status(401).json({
      message: 'Invalid token',
    });

  }
}

module.exports = verifyToken;
