// ===== API SERVICE =====
const API_BASE_URL = 'http://localhost:8000/api';

// Get token from localStorage
function getAuthToken() {
  return localStorage.getItem('nk_auth_token');
}

// Set token in localStorage
function setAuthToken(token) {
  localStorage.setItem('nk_auth_token', token);
}

// Clear token
function clearAuthToken() {
  localStorage.removeItem('nk_auth_token');
}

// API request helper
async function apiRequest(endpoint, options = {}) {
  const url = `${API_BASE_URL}${endpoint}`;
  const headers = {
    'Content-Type': 'application/json',
    ...options.headers
  };

  const token = getAuthToken();
  if (token) {
    headers['Authorization'] = `Token ${token}`;
  }

  try {
    const response = await fetch(url, {
      credentials: options.credentials || 'include',
      ...options,
      headers
    });

    if (!response.ok) {
      if (response.status === 401) {
        clearAuthToken();
        window.location.reload();
      }
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    return await response.json();
  } catch (error) {
    console.error('API Error:', error);
    throw error;
  }
}

// ===== AUTH APIs =====
async function registerUser(userData) {
  return apiRequest('/register/', {
    method: 'POST',
    body: JSON.stringify({
      username: userData.username,
      email: userData.email,
      password: userData.password,
      password2: userData.password,
    })
  });
}

async function loginUser(email, password) {
  const response = await apiRequest('/login/', {
    method: 'POST',
    body: JSON.stringify({ email, password })
  });

  if (response.token) {
    setAuthToken(response.token);
    return response.user;
  }
  return null;
}

async function getUserProfile() {
  return apiRequest('/profile/', { method: 'GET' });
}

function logoutUser() {
  clearAuthToken();
}

// ===== PRODUCT APIs =====
async function getProducts(filters = {}) {
  let endpoint = '/products/?format=json';
  
  if (filters.category && filters.category !== 'All') {
    endpoint += `&category=${filters.category}`;
  }
  if (filters.search) {
    endpoint += `&search=${filters.search}`;
  }

  return apiRequest(endpoint);
}

async function getProduct(productId) {
  return apiRequest(`/products/${productId}/`);
}

async function getCategories() {
  return apiRequest('/categories/?format=json');
}

// ===== CART APIs =====
async function getCart() {
  return apiRequest('/cart/', { method: 'GET' });
}

async function updateCart(items) {
  return apiRequest('/cart/', {
    method: 'POST',
    body: JSON.stringify({ items })
  });
}

// ===== ORDER APIs =====
async function getOrders() {
  return apiRequest('/orders/?format=json', { method: 'GET' });
}

async function getOrder(orderId) {
  return apiRequest(`/orders/${orderId}/`);
}

async function createOrder(orderData) {
  return apiRequest('/orders/create/', {
    method: 'POST',
    body: JSON.stringify(orderData)
  });
}

// ===== REVIEW APIs =====
async function createReview(reviewData) {
  return apiRequest('/reviews/create/', {
    method: 'POST',
    body: JSON.stringify(reviewData)
  });
}

// ===== NOTIFICATION APIs =====
async function getNotifications() {
  return apiRequest('/notifications/?format=json', { method: 'GET' });
}

export { registerUser, loginUser, getUserProfile, logoutUser, getProducts, getProduct, getCategories, getCart, updateCart, getOrders, getOrder, createOrder, createReview, getNotifications };