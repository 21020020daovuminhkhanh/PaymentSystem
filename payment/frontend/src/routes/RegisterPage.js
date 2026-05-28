import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { USER_API } from '../api/config';
import '../styles/layout.css';
import '../styles/auth.css';

function RegisterPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('BUYER');
  const [message, setMessage] = useState('');

  const register = async (event) => {
    event.preventDefault();

    try {
      await axios.post(`${USER_API}/register`, {
        email,
        password,
        role,
      });

      setMessage('Register success. Redirecting to login...');
      setTimeout(() => navigate('/login'), 700);
    } catch (err) {
      setMessage(err.response?.data?.message || 'Register failed');
    }
  };

  return (
    <main className="app-page">
      <section className="auth-panel">
        <h1>Register</h1>

        <form onSubmit={register} className="form-stack">
          <input
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <input
            type="password"
            placeholder="Password at least 6 characters"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          <select value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="BUYER">BUYER</option>
            <option value="SELLER">SELLER</option>
            <option value="ADMIN">ADMIN</option>
          </select>

          <button type="submit">Create Account</button>
        </form>

        <p>
          Already have an account? <Link to="/login">Login</Link>
        </p>

        {message && <p>{message}</p>}
      </section>
    </main>
  );
}

export default RegisterPage;
