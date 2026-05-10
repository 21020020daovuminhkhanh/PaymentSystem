const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
require('dotenv').config();
const app = express();
const verifyToken = require('./middleware/authMiddleware');

const requireRole = require('./middleware/roleMiddleware');
app.use(cors());
app.use(express.json());

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';

const pool = new Pool({
    user: 'postgres',
    host: 'postgres',
    database: 'payment_db',
    password: 'postgres',
    port: 5432,
});

app.get('/', (req, res) => {
    res.send('User Service running');
});

//
// REGISTER
//
app.post('/register', async (req, res) => {
    try {
        const { email, password, role } = req.body;
        const normalizedEmail = typeof email === 'string'
            ? email.trim().toLowerCase()
            : '';
        const normalizedRole = role || 'BUYER';

        const allowedRoles = ['BUYER', 'SELLER', 'ADMIN'];

        if (!normalizedEmail || !password || !normalizedRole) {
            return res.status(400).json({
                message: 'Missing required fields',
            });
        }

        if (password.length < 6) {
            return res.status(400).json({
                message: 'Password must be at least 6 characters',
            });
        }

        if (!allowedRoles.includes(normalizedRole)) {
            return res.status(400).json({
                message: 'Invalid role',
            });
        }

        // check existing user
        const existing = await pool.query(
            'SELECT * FROM users WHERE email = $1',
            [normalizedEmail]
        );

        if (existing.rows.length > 0) {
            return res.status(400).json({
                message: 'Email already exists',
            });
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        const userId = crypto.randomUUID();

        const result = await pool.query(
            `INSERT INTO users (id, email, password_hash, role)
       VALUES ($1, $2, $3, $4)
       RETURNING id, email, role`,
            [userId, normalizedEmail, hashedPassword, normalizedRole]
        );

        res.json(result.rows[0]);
    } catch (err) {
        console.error(err);
        res.status(500).send('Register error');
    }
});

//
// LOGIN
//
app.post('/login', async (req, res) => {
    try {
        const { email, password } = req.body;
        const normalizedEmail = typeof email === 'string'
            ? email.trim().toLowerCase()
            : '';

        if (!normalizedEmail || !password) {
            return res.status(400).json({
                message: 'Missing credentials',
            });
        }

        const result = await pool.query(
            'SELECT * FROM users WHERE email = $1',
            [normalizedEmail]
        );

        if (result.rows.length === 0) {
            return res.status(401).json({
                message: 'Invalid credentials',
            });
        }

        const user = result.rows[0];

        const validPassword = await bcrypt.compare(
            password,
            user.password_hash
        );

        if (!validPassword) {
            return res.status(401).json({
                message: 'Invalid credentials',
            });
        }

        const token = jwt.sign(
            {
                userId: user.id,
                email: user.email,
                role: user.role,
            },
            JWT_SECRET,
            {
                expiresIn: '1d',
            }
        );

        res.json({
            token,
            user: {
                id: user.id,
                email: user.email,
                role: user.role,
            },
        });
    } catch (err) {
        console.error(err);
        res.status(500).send('Login error');
    }
});

app.get(
    '/profile',
    verifyToken,
    async (req, res) => {

        res.json({
            message: 'Protected route success',
            user: req.user,
        });

    }
);

app.get(
    '/seller-only',
    verifyToken,
    requireRole('SELLER'),
    async (req, res) => {

        res.json({
            message: 'Welcome seller',
        });

    }
);

app.listen(3003, () => {
    console.log('User Service running on port 3003');
});
