import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { USER_API } from '../api/config';
import { saveSession } from '../utils/storage';
import '../styles/layout.css';
import '../styles/auth.css';

function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');

  const login = async (event) => {
    event.preventDefault();

    try {
      const res = await axios.post(`${USER_API}/login`, {
        email,
        password,
      });

      saveSession(res.data.token, res.data.user);
      navigate(res.data.user.role === 'ADMIN' ? '/admin/events' : '/home');
    } catch (err) {
      setMessage(err.response?.data?.message || 'Login failed');
    }
  };

  return (
    <main className="app-page">
      <section className="auth-panel">
        <h1>Login</h1>

        <form onSubmit={login} className="form-stack">
          <input
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <input
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          <button type="submit">Login</button>
        </form>

        <p>
          No account yet? <Link to="/register">Register</Link>
        </p>

        {message && <p>{message}</p>}
      </section>
    </main>
  );
}

export default LoginPage;
