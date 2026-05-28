import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { getToken } from './utils/storage';
import AdminEventsPage from './routes/AdminEventsPage';
import AdminRoute from './routes/AdminRoute';
import CheckoutPage from './routes/CheckoutPage';
import HomePage from './routes/HomePage';
import LoginPage from './routes/LoginPage';
import ProtectedRoute from './routes/ProtectedRoute';
import RegisterPage from './routes/RegisterPage';
import './App.css';

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route
          path="/home"
          element={(
            <ProtectedRoute>
              <HomePage />
            </ProtectedRoute>
          )}
        />
        <Route
          path="/checkout"
          element={(
            <ProtectedRoute>
              <CheckoutPage />
            </ProtectedRoute>
          )}
        />
        <Route
          path="/admin/events"
          element={(
            <AdminRoute>
              <AdminEventsPage />
            </AdminRoute>
          )}
        />
        <Route path="*" element={<Navigate to={getToken() ? '/home' : '/login'} replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
