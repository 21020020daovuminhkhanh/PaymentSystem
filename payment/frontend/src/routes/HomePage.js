import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { ORDER_API } from '../api/config';
import { clearSession, getCart, getUser, saveCart } from '../utils/storage';
import '../styles/layout.css';
import '../styles/home.css';

function HomePage() {
  const navigate = useNavigate();
  const user = getUser();
  const [products, setProducts] = useState([]);
  const [cart, setCart] = useState(getCart);
  const [message, setMessage] = useState('');

  useEffect(() => {
    async function fetchProducts() {
      try {
        const res = await axios.get(`${ORDER_API}/products`);
        setProducts(res.data);
      } catch (err) {
        setMessage('Cannot load products');
      }
    }

    fetchProducts();
  }, []);

  useEffect(() => {
    saveCart(cart);
  }, [cart]);

  const cartTotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.price * item.quantity, 0),
    [cart]
  );

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  const addToCart = (product) => {
    setCart((currentCart) => {
      const existing = currentCart.find((item) => item.id === product.id);

      if (existing) {
        return currentCart.map((item) => (
          item.id === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        ));
      }

      return [
        ...currentCart,
        {
          id: product.id,
          name: product.name,
          price: product.price,
          quantity: 1,
        },
      ];
    });
  };

  const changeQuantity = (productId, quantity) => {
    const nextQuantity = Number(quantity);

    setCart((currentCart) => (
      currentCart
        .map((item) => (
          item.id === productId
            ? { ...item, quantity: nextQuantity }
            : item
        ))
        .filter((item) => item.quantity > 0)
    ));
  };

  const logout = () => {
    clearSession();
    navigate('/login');
  };

  return (
    <main className="app-page">
      <header className="page-header">
        <div>
          <h1>Commerce Home</h1>
          <p>Select products and prepare an order.</p>
        </div>
        <div className="header-actions">
          {user.role === 'ADMIN' && (
            <button onClick={() => navigate('/admin/events')}>Admin Events</button>
          )}
          <button onClick={logout}>Logout</button>
        </div>
      </header>

      {message && <p>{message}</p>}

      <section className="home-layout">
        <div>
          <h2>Products</h2>

          <section className="product-grid">
            {products.map((product) => (
              <article key={product.id} className="product-card">
                <h3>{product.name}</h3>
                <p>{product.description}</p>
                <p>Price: {product.price}</p>
                <p>Stock: {product.stock}</p>
                <button onClick={() => addToCart(product)}>Add to Order</button>
              </article>
            ))}
          </section>
        </div>

        <aside className="cart-panel">
          <h2>Order Draft</h2>

          {cart.length === 0 ? (
            <p>No items selected.</p>
          ) : (
            <div className="cart-items">
              {cart.map((item) => (
                <div key={item.id} className="cart-row">
                  <div>
                    <strong>{item.name}</strong>
                    <p>Price: {item.price}</p>
                  </div>

                  <input
                    type="number"
                    min="0"
                    value={item.quantity}
                    onChange={(e) => changeQuantity(item.id, e.target.value)}
                    className="quantity-input"
                  />
                </div>
              ))}

              <p>Items: {cartCount}</p>
              <h3>Total: {cartTotal}</h3>

              <button onClick={() => navigate('/checkout')} disabled={cart.length === 0}>
                Prepare Checkout
              </button>
            </div>
          )}
        </aside>
      </section>
    </main>
  );
}

export default HomePage;
