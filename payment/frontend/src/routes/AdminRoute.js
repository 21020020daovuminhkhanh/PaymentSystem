import React from 'react';
import { Navigate } from 'react-router-dom';
import { getToken, getUser } from '../utils/storage';

function AdminRoute({ children }) {
  if (!getToken()) {
    return <Navigate to="/login" replace />;
  }

  if (getUser().role !== 'ADMIN') {
    return <Navigate to="/home" replace />;
  }

  return children;
}

export default AdminRoute;
