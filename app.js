// ===== GLOBAL STATE =====
const state = {
  // Data
  products: [],
  categories: [],
  banners: [],
  reviews: [],

  // User state
  theme: localStorage.getItem('nk_theme') || 'light',
  isLoggedIn: localStorage.getItem('nk_loggedIn') === 'true',
  currentUser: localStorage.getItem('nk_user') || null,
  isAdmin: localStorage.getItem('nk_admin') === 'true',

  // Cart & Favourites
  cart: JSON.parse(localStorage.getItem('nk_cart') || '[]'),
  favourites: JSON.parse(localStorage.getItem('nk_favourites') || '[]'),
  recentlyViewed: JSON.parse(localStorage.getItem('nk_recently') || '[]'),

  // Orders & Notifications
  orders: JSON.parse(localStorage.getItem('nk_orders') || '[]'),
  notifications: [],

  // UI state
  currentRoute: 'home',
  currentProductId: null,
  searchQuery: '',
  currentBanner: 0,
  activeCategory: 'All',
  sortBy: 'default'
};

const API_BASE_URL = 'http://localhost:8000/api';

function getAuthToken() {
  return localStorage.getItem('nk_auth_token');
}

function setAuthToken(token) {
  localStorage.setItem('nk_auth_token', token);
}

function clearAuthToken() {
  localStorage.removeItem('nk_auth_token');
}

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

  const response = await fetch(url, {
    credentials: options.credentials || 'include',
    ...options,
    headers
  });

  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch (error) {
    data = null;
  }

  if (!response.ok) {
    if (response.status === 401) {
      clearAuthToken();
      localStorage.setItem('nk_loggedIn', 'false');
      localStorage.setItem('nk_user', '');
      localStorage.setItem('nk_admin', 'false');
    }

    const message = data?.detail || data?.error || data?.non_field_errors?.[0] || `HTTP error ${response.status}`;
    throw new Error(message);
  }

  return data;
}

async function backendLogin(email, password) {
  const response = await apiRequest('/login/', {
    method: 'POST',
    body: JSON.stringify({ email, password })
  });

  const token = response?.token || response?.auth_token;
  if (token) {
    setAuthToken(token);
  }

  return response;
}

async function backendRegister(username, email, password) {
  const response = await apiRequest('/register/', {
    method: 'POST',
    body: JSON.stringify({ username, email, password, password2: password })
  });

  const token = response?.token || response?.auth_token;
  if (token) {
    setAuthToken(token);
  }

  return response;
}

async function fetchUserProfile() {
  return apiRequest('/profile/', { method: 'GET' });
}

async function restoreAuthState() {
  try {
    const profile = await fetchUserProfile();
    const username = profile.username || profile.email || profile.name || state.currentUser;

    state.isLoggedIn = true;
    state.currentUser = username;
    state.isAdmin = Boolean(profile.is_staff || profile.is_superuser || state.isAdmin);

    localStorage.setItem('nk_loggedIn', 'true');
    localStorage.setItem('nk_user', state.currentUser);
    localStorage.setItem('nk_admin', state.isAdmin ? 'true' : 'false');
  } catch (error) {
    clearAuthToken();
    state.isLoggedIn = false;
    state.currentUser = null;
    state.isAdmin = false;
    localStorage.setItem('nk_loggedIn', 'false');
    localStorage.setItem('nk_user', '');
    localStorage.setItem('nk_admin', 'false');
  }
}

// ===== INITIALIZE APP =====
let DATA = null;

async function initApp() {
  try {
    const response = await fetch('data.json');
    DATA = await response.json();

    state.products = JSON.parse(localStorage.getItem('nk_products')) || DATA.products;
    state.categories = JSON.parse(localStorage.getItem('nk_categories')) || DATA.categories;
    state.banners = DATA.banners;
    state.reviews = JSON.parse(localStorage.getItem('nk_reviews')) || DATA.reviews;
    state.notifications = JSON.parse(localStorage.getItem('nk_notifications')) || DATA.initialNotifications;

    applyTheme();
    await restoreAuthState();
    setupEventListeners();
    updateUI();
    renderCurrentPage();

    // Start banner rotation
    setInterval(() => {
      state.currentBanner = (state.currentBanner + 1) % state.banners.length;
      if (state.currentRoute === 'home') {
        renderBanners();
      }
    }, 4000);

  } catch (error) {
    console.error('Failed to load data:', error);
    showToast('Failed to load application data', 'error');
  }
}

// ===== THEME =====
function applyTheme() {
  document.body.className = state.theme === 'dark' ? 'dark-theme' : 'light-theme';
}

function toggleTheme() {
  state.theme = state.theme === 'light' ? 'dark' : 'light';
  localStorage.setItem('nk_theme', state.theme);
  applyTheme();
}

// ===== ROUTING =====
function navigate(route, params = {}) {
  state.currentRoute = route;

  if (params.productId) state.currentProductId = params.productId;
  if (params.search !== undefined) state.searchQuery = params.search;
  if (params.category) state.activeCategory = params.category;

  // 👉 ADD THIS LINE (IMPORTANT)
  history.pushState({ route, ...params }, '', `#${route}`);

  // Hide user dropdown and mobile search
  document.getElementById('userDropdown').classList.remove('show');
  document.getElementById('mobileSearch').classList.remove('show');

  renderCurrentPage();
  updateUI();

  // Scroll to top
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderCurrentPage() {
  // Hide all pages
  document.querySelectorAll('.page').forEach(page => page.classList.remove('active'));

  // Show current page
  const currentPage = document.getElementById(`page-${state.currentRoute}`);
  if (currentPage) {
    currentPage.classList.add('active');
  }

  // Update bottom nav
  document.querySelectorAll('.bottom-nav-item').forEach(item => {
    item.classList.remove('active');
    if (item.dataset.route === state.currentRoute) {
      item.classList.add('active');
    }
  });

  // Show/hide back button
  const showBackBtn = state.currentRoute !== 'home';
  document.getElementById('backBtn').style.display = showBackBtn ? 'flex' : 'none';

  // Render page content
  switch (state.currentRoute) {
    case 'home':
      renderHomePage();
      break;
    case 'categories':
      renderCategoriesPage();
      break;
    case 'category-products':
      renderCategoryProductsPage();
      break;
    case 'product':
      renderProductDetailPage();
      break;
    case 'cart':
      renderCartPage();
      break;
    case 'checkout':
      renderCheckoutPage();
      break;
    case 'favourites':
      renderFavouritesPage();
      break;
    case 'orders':
      renderOrdersPage();
      break;
    case 'search':
      renderSearchPage();
      break;
    case 'recently-viewed':
      renderRecentlyViewedPage();
      break;
    case 'notifications':
      renderNotificationsPage();
      break;
    case 'login':
      renderLoginPage();
      break;
    case 'admin':
      renderAdminPage();
      break;
  }
}

// ===== EVENT LISTENERS =====
function setupEventListeners() {
  // Theme toggle
  document.getElementById('themeToggle').addEventListener('click', toggleTheme);

  // Search toggle
  document.getElementById('searchToggle').addEventListener('click', () => {
    const mobileSearch = document.getElementById('mobileSearch');
    mobileSearch.classList.toggle('show');
    if (mobileSearch.classList.contains('show')) {
      document.getElementById('mobileSearchInput').focus();
    }
  });

  // Search inputs
  const searchInputs = ['navSearchInput', 'mobileSearchInput'];
  searchInputs.forEach(id => {
    document.getElementById(id).addEventListener('input', (e) => {
    const value = e.target.value.toLowerCase();
state.searchQuery = value;

// 🔥 Suggestions logic add pannunga
const suggestionsBox = document.getElementById('searchSuggestions');

if (!value) {
  suggestionsBox.innerHTML = '';
  renderProductsSection();
  return;
}

// 👉 dynamic suggestions from products
const suggestions = state.products.flatMap(p => [
  p.name.toLowerCase(),
  `${p.name.toLowerCase()} for men`,
  `${p.name.toLowerCase()} for women`,
  `${p.category.toLowerCase()}`,
  ...p.tags.map(t => t.toLowerCase())
]);

const filtered = [...new Set(suggestions)]
  .filter(item => item.includes(value))
  .slice(0, 8);

suggestionsBox.innerHTML = filtered.map(item => `
  <div class="suggestion-item" onclick="selectSuggestion('${item}')">
    🔍 ${item}
  </div>
`).join('');

// 👉 still filter products
if (state.currentRoute === 'home') {
  renderProductsSection();
}
    });
  });

  // User avatar
  document.getElementById('userAvatar').addEventListener('click', (e) => {
    e.stopPropagation();
    document.getElementById('userDropdown').classList.toggle('show');
  });

  // Close dropdown when clicking outside
  document.addEventListener('click', () => {
    document.getElementById('userDropdown').classList.remove('show');
  });

  // Dropdown items
  document.querySelectorAll('.dropdown-item[data-route]').forEach(item => {
    item.addEventListener('click', () => navigate(item.dataset.route));
  });

  document.getElementById('adminLink').addEventListener('click', () => {
    if (state.isAdmin) {
      navigate('admin');
    }
  });

  // Auth
  document.getElementById('logoutBtn').addEventListener('click', handleAuth);

  // Back button
  document.getElementById('backBtn').addEventListener('click', () => navigate('home'));

  // Bottom nav
  document.querySelectorAll('.bottom-nav-item').forEach(item => {
    item.addEventListener('click', () => navigate(item.dataset.route));
  });

  // Nav cart and notifications
  document.querySelectorAll('[data-route="cart"]').forEach(btn => {
    btn.addEventListener('click', () => navigate('cart'));
  });

  document.querySelectorAll('[data-route="notifications"]').forEach(btn => {
    btn.addEventListener('click', () => navigate('notifications'));
  });

  // Login forms
  document.getElementById('loginForm').addEventListener('submit', handleLogin);
  document.getElementById('signupForm').addEventListener('submit', handleSignup);
  document.getElementById('forgotForm').addEventListener('submit', handleForgotPassword);

  // Login tabs
  document.querySelectorAll('.login-tab').forEach(tab => {
    tab.addEventListener('click', (e) => {
      e.preventDefault();
      const tabType = tab.dataset.tab;
      document.querySelectorAll('.login-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');

      document.querySelectorAll('.login-form').forEach(f => f.classList.remove('active'));
      const formId = tabType === 'forgot' ? 'forgotForm' : `${tabType}Form`;
      const form = document.getElementById(formId);
      if (form) form.classList.add('active');
    });
  });

  // Mark all notifications as read
  document.getElementById('markAllReadBtn').addEventListener('click', markAllNotificationsRead);

  // Product modal
  document.getElementById('modalClose').addEventListener('click', closeProductModal);
  document.getElementById('cancelProductBtn').addEventListener('click', closeProductModal);
  document.getElementById('productForm').addEventListener('submit', handleProductFormSubmit);
}

// ===== UI UPDATES =====
function updateUI() {
  // Update cart badge
  const cartCount = state.cart.reduce((sum, item) => sum + item.quantity, 0);
  const cartBadges = [
    document.getElementById('cartBadge'),
    document.getElementById('bottomCartBadge')
  ];
  cartBadges.forEach(badge => {
    if (cartCount > 0) {
      badge.textContent = cartCount;
      badge.style.display = 'block';
    } else {
      badge.style.display = 'none';
    }
  });

  // Update notification badge
  const unreadCount = state.notifications.filter(n => !n.read).length;
  const notifBadge = document.getElementById('notificationBadge');
  if (unreadCount > 0) {
    notifBadge.textContent = unreadCount;
    notifBadge.style.display = 'block';
  } else {
    notifBadge.style.display = 'none';
  }

  // Update user info
  const userInfo = document.getElementById('userInfo');
  const authText = document.getElementById('authText');
  const adminLink = document.getElementById('adminLink');

  if (state.isLoggedIn) {
    userInfo.innerHTML = `<span style="font-weight: 600;">${state.currentUser}</span>`;
    authText.textContent = 'Logout';
    if (state.isAdmin) {
      adminLink.style.display = 'flex';
    }
  } else {
    userInfo.innerHTML = '<span class="guest-text">Guest User</span>';
    authText.textContent = 'Login';
    adminLink.style.display = 'none';
  }

  // Sync search inputs
  const searchValue = state.searchQuery;
  document.getElementById('navSearchInput').value = searchValue;
  document.getElementById('mobileSearchInput').value = searchValue;
}

// ===== AUTHENTICATION =====
function handleAuth() {
  if (state.isLoggedIn) {
    // Logout
    state.isLoggedIn = false;
    state.currentUser = null;
    state.isAdmin = false;
    localStorage.setItem('nk_loggedIn', 'false');
    localStorage.setItem('nk_user', '');
    localStorage.setItem('nk_admin', 'false');
    clearAuthToken();
    showToast('Logged out successfully', 'success');
    navigate('home');
  } else {
    // Go to login
    navigate('login');
  }
}

async function handleLogin(e) {
  e.preventDefault();
  const email = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;

  if (!email || !password) {
    showToast('Please enter email and password', 'error');
    return;
  }

  try {
    const response = await backendLogin(email, password);
    const user = response.user || response;
    const username = user.username || user.email || user.name || email;
    const isAdmin = Boolean(user.is_staff || user.is_superuser || user.is_admin);

    state.isLoggedIn = true;
    state.currentUser = username;
    state.isAdmin = isAdmin;

    localStorage.setItem('nk_loggedIn', 'true');
    localStorage.setItem('nk_user', username);
    localStorage.setItem('nk_admin', isAdmin ? 'true' : 'false');

    showToast('Login successful!', 'success');
    navigate(isAdmin ? 'admin' : 'home');
  } catch (error) {
    showToast(error.message || 'Invalid email or password', 'error');
  }
}

function handleForgotPassword(e) {
  e.preventDefault();
  const email = document.getElementById('forgotEmail').value.trim();
  const users = JSON.parse(localStorage.getItem('nk_users') || '[]');
  const user = users.find(u => u.email === email);

  if (!user) {
    showToast('Email not found. Please create an account first.', 'error');
    return;
  }

  const verificationCode = Math.random().toString(36).substring(2, 8).toUpperCase();
  localStorage.setItem('nk_resetCode_' + email, verificationCode);
  localStorage.setItem('nk_resetEmail', email);

  showToast(`Verification code: ${verificationCode} (shown for demo)`, 'success');
  document.getElementById('verificationSection').style.display = 'block';
}

function handleResetPassword() {
  const email = localStorage.getItem('nk_resetEmail');
  const savedCode = localStorage.getItem('nk_resetCode_' + email);
  const enteredCode = document.getElementById('verificationCode').value.trim();
  const newPassword = document.getElementById('newPassword').value;

  if (!enteredCode || !newPassword) {
    showToast('Please enter verification code and new password', 'error');
    return;
  }

  if (enteredCode !== savedCode) {
    showToast('Incorrect verification code', 'error');
    return;
  }

  if (newPassword.length < 6) {
    showToast('Password must be at least 6 characters', 'error');
    return;
  }

  const users = JSON.parse(localStorage.getItem('nk_users') || '[]');
  const userIndex = users.findIndex(u => u.email === email);

  if (userIndex !== -1) {
    users[userIndex].password = newPassword;
    localStorage.setItem('nk_users', JSON.stringify(users));
    localStorage.removeItem('nk_resetCode_' + email);
    localStorage.removeItem('nk_resetEmail');
    showToast('Password reset successfully! Please login with new password.', 'success');
    document.getElementById('forgotForm').reset();
    document.getElementById('verificationSection').style.display = 'none';
  }
}

function handleSocialLogin(provider) {
  showToast(`Redirecting to ${provider} login...`, 'info');

  const providerUrls = {
    google: 'http://localhost:8000/accounts/google/login/',
    facebook: 'http://localhost:8000/accounts/facebook/login/'
  };

  const redirectUrl = providerUrls[provider.toLowerCase()];
  if (!redirectUrl) {
    showToast('Social login provider not configured', 'error');
    return;
  }

  window.location.href = redirectUrl;
}

async function handleSignup(e) {
  e.preventDefault();
  const name = document.getElementById('signupName').value.trim();
  const email = document.getElementById('signupEmail').value.trim();
  const password = document.getElementById('signupPassword').value;

  if (!name || !email || !password) {
    showToast('Please fill all signup fields', 'error');
    return;
  }

  if (password.length < 6) {
    showToast('Password must be at least 6 characters', 'error');
    return;
  }

  try {
    await backendRegister(name, email, password);
    const response = await backendLogin(email, password);
    const user = response.user || response;
    const username = user.username || user.email || user.name || name;
    const isAdmin = Boolean(user.is_staff || user.is_superuser || user.is_admin);

    state.isLoggedIn = true;
    state.currentUser = username;
    state.isAdmin = isAdmin;

    localStorage.setItem('nk_loggedIn', 'true');
    localStorage.setItem('nk_user', username);
    localStorage.setItem('nk_admin', isAdmin ? 'true' : 'false');

    showToast('Account created and logged in successfully!', 'success');
    navigate('home');
  } catch (error) {
    showToast(error.message || 'Signup failed', 'error');
  }
}

// ===== CART FUNCTIONS =====
function addToCart(product, quantity = 1) {
  if (!product.inStock) {
    showToast('This product is out of stock', 'error');
    return;
  }

  const existingItem = state.cart.find(item => item.product.id === product.id);

  if (existingItem) {
    existingItem.quantity += quantity;
  } else {
    state.cart.push({ product, quantity });
  }

  localStorage.setItem('nk_cart', JSON.stringify(state.cart));
  updateUI();
  showToast(`${product.name} added to cart`, 'success');
}

function removeFromCart(productId) {
  state.cart = state.cart.filter(item => item.product.id !== productId);
  localStorage.setItem('nk_cart', JSON.stringify(state.cart));
  updateUI();
  renderCartPage();
  showToast('Item removed from cart', 'info');
}

function updateQuantity(productId, quantity) {
  if (quantity <= 0) {
    removeFromCart(productId);
    return;
  }

  const item = state.cart.find(item => item.product.id === productId);
  if (item) {
    item.quantity = quantity;
    localStorage.setItem('nk_cart', JSON.stringify(state.cart));
    updateUI();
    renderCartPage();
  }
}

function clearCart() {
  state.cart = [];
  localStorage.setItem('nk_cart', JSON.stringify(state.cart));
  updateUI();
}

function hasDeliveredOrderForProduct(productId) {
  return state.orders.some(order =>
    order.status === 'Delivered' &&
    order.customer === state.currentUser &&
    order.items.some(item => item.product.id === productId)
  );
}

function hasPostedReviewForProduct(productId) {
  return state.reviews.some(review =>
    review.productId === productId &&
    review.username === state.currentUser
  );
}

function submitReview(e, productId) {
  e.preventDefault();

  if (!state.isLoggedIn) {
    showToast('Login to write a review', 'error');
    return;
  }

  if (!hasDeliveredOrderForProduct(productId)) {
    showToast('Review available only after delivery', 'error');
    return;
  }

  if (hasPostedReviewForProduct(productId)) {
    showToast('You have already reviewed this product', 'info');
    return;
  }

  const rating = parseInt(document.getElementById('reviewRating').value, 10);
  const comment = document.getElementById('reviewComment').value.trim();

  if (!comment) {
    showToast('Please write your review', 'error');
    return;
  }

  const product = state.products.find(p => p.id === productId);
  if (!product) return;

  const review = {
    id: 'rev' + Date.now(),
    productId,
    username: state.currentUser,
    rating,
    comment,
    date: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
  };

  state.reviews.push(review);
  localStorage.setItem('nk_reviews', JSON.stringify(state.reviews));

  const previousReviews = product.reviews || 0;
  const previousRating = product.rating || 0;
  product.reviews = previousReviews + 1;
  product.rating = ((previousRating * previousReviews) + rating) / product.reviews;
  localStorage.setItem('nk_products', JSON.stringify(state.products));

  showToast('Review submitted successfully', 'success');
  renderProductDetailPage();
}

// ===== FAVOURITES =====
function toggleFavourite(productId) {
  if (state.favourites.includes(productId)) {
    state.favourites = state.favourites.filter(id => id !== productId);
    showToast('Removed from favourites', 'info');
  } else {
    state.favourites.push(productId);
    showToast('Added to favourites', 'success');
  }

  localStorage.setItem('nk_favourites', JSON.stringify(state.favourites));
  updateUI();

  // Re-render if on favourites page
  if (state.currentRoute === 'favourites') {
    renderFavouritesPage();
  }
}

// ===== RECENTLY VIEWED =====
function addRecentlyViewed(productId) {
  state.recentlyViewed = state.recentlyViewed.filter(id => id !== productId);
  state.recentlyViewed.unshift(productId);
  state.recentlyViewed = state.recentlyViewed.slice(0, 10);
  localStorage.setItem('nk_recently', JSON.stringify(state.recentlyViewed));
}

// ===== ORDERS =====
function placeOrder(address, phone, name, paymentMethod) {
  if (state.cart.length === 0) return null;

  const total = state.cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0);

  const order = {
    id: 'NK' + Date.now(),
    customer: state.currentUser || 'Guest',
    items: [...state.cart],
    total,
    status: 'Ordered',
    date: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
    address: `${name}, ${address}`,
    phone,
    paymentMethod,
    estimatedDelivery: new Date(Date.now() + 5 * 86400000).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
  };

  state.orders.unshift(order);
  localStorage.setItem('nk_orders', JSON.stringify(state.orders));

  // Add notification
  addNotification({
    id: 'n' + Date.now(),
    title: '🎉 Order Placed!',
    message: `Your order ${order.id} has been placed successfully!`,
    time: 'Just now',
    read: false,
    type: 'order',
    orderId: order.id
  });

  clearCart();
  return order;
}

function updateOrderStatus(orderId, status) {
  const order = state.orders.find(o => o.id === orderId);
  if (order) {
    order.status = status;
    localStorage.setItem('nk_orders', JSON.stringify(state.orders));

    addNotification({
      id: 'n' + Date.now(),
      title: `📦 Order ${status}`,
      message: `Your order ${orderId} is now ${status}.`,
      time: 'Just now',
      read: false,
      type: 'order',
      orderId
    });

    renderOrdersPage();
    showToast(`Order status updated to ${status}`, 'success');
  }
}

// ===== NOTIFICATIONS =====
function addNotification(notification) {
  state.notifications.unshift(notification);
  localStorage.setItem('nk_notifications', JSON.stringify(state.notifications));
  updateUI();
}

function markNotificationRead(id) {
  const notif = state.notifications.find(n => n.id === id);
  if (notif) {
    notif.read = true;
    localStorage.setItem('nk_notifications', JSON.stringify(state.notifications));
    updateUI();
    renderNotificationsPage();
  }
}

function markAllNotificationsRead() {
  state.notifications.forEach(n => n.read = true);
  localStorage.setItem('nk_notifications', JSON.stringify(state.notifications));
  updateUI();
  renderNotificationsPage();
  showToast('All notifications marked as read', 'success');
}

// ===== PRODUCT MANAGEMENT (ADMIN) =====
let editingProductId = null;

function openProductModal(productId = null) {
  editingProductId = productId;
  const modal = document.getElementById('productModal');
  const title = document.getElementById('modalTitle');
  const currentImagesDiv = document.getElementById('currentImages');
  const currentImagesList = document.getElementById('currentImagesList');

  if (productId) {
    title.textContent = 'Edit Product';
    const product = state.products.find(p => p.id === productId);
    if (product) {
      document.getElementById('productName').value = product.name;
      document.getElementById('productCategory').value = product.category;
      document.getElementById('productPrice').value = product.price;
      document.getElementById('productOriginalPrice').value = product.originalPrice;
      document.getElementById('productStock').value = product.inStock;
      document.getElementById('productDescription').value = product.description;
      document.getElementById('productTags').value = product.tags.join(', ');

      // Clear file input and show current images
      document.getElementById('productImages').value = '';

      // Show current images
      const images = product.images || [product.image];
      currentImagesList.innerHTML = images.map(img => `
        <img src="${img}" alt="Current image" style="width: 50px; height: 50px; object-fit: cover; border-radius: 4px; border: 1px solid var(--border-color);" />
      `).join('');
      currentImagesDiv.style.display = 'block';
    }
  } else {
    title.textContent = 'Add New Product';
    document.getElementById('productForm').reset();
    currentImagesDiv.style.display = 'none';
  }

  modal.classList.add('show');
}

function closeProductModal() {
  document.getElementById('productModal').classList.remove('show');
  editingProductId = null;
}

function handleProductFormSubmit(e) {
  e.preventDefault();

  const name = document.getElementById('productName').value.trim();
  const category = document.getElementById('productCategory').value;
  const price = parseInt(document.getElementById('productPrice').value);
  const originalPrice = parseInt(document.getElementById('productOriginalPrice').value);
  const imageFiles = document.getElementById('productImages').files;
  const inStock = document.getElementById('productStock').value === 'true';
  const description = document.getElementById('productDescription').value.trim();
  const tags = document.getElementById('productTags').value.split(',').map(t => t.trim()).filter(t => t);

  const discount = Math.round(((originalPrice - price) / originalPrice) * 100);

  // Convert files to base64 data URLs
  const convertFilesToBase64 = (files) => {
    return Promise.all(Array.from(files).map(file => {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
    }));
  };

  const processForm = async (images) => {
    if (editingProductId) {
      // Update existing product
      const product = state.products.find(p => p.id === editingProductId);
      if (product) {
        Object.assign(product, {
          name,
          category,
          price,
          originalPrice,
          discount,
          image: images[0],   // main image
          images: images,     // full gallery
          inStock,
          description,
          tags
        });
        showToast('Product updated successfully', 'success');
      }
    } else {
      // Add new product
      const newProduct = {
        id: 'p' + Date.now(),
        name, category, price, originalPrice, discount,
        rating: 4.5,
        reviews: 0,
        image: images[0],   // main image
        images: images,     // full gallery
        description,
        inStock,
        tags
      };
      state.products.unshift(newProduct);
      showToast('Product added successfully', 'success');
    }

    localStorage.setItem('nk_products', JSON.stringify(state.products));
    closeProductModal();
    renderAdminPage();
  };

  if (imageFiles.length > 0) {
    // New images uploaded
    convertFilesToBase64(imageFiles).then(processForm);
  } else if (editingProductId) {
    // Editing existing product without changing images
    const product = state.products.find(p => p.id === editingProductId);
    processForm(product.images || [product.image]);
  } else {
    showToast('Please select at least one product image', 'error');
  }
}

function deleteProduct(productId) {
  if (confirm('Are you sure you want to delete this product?')) {
    state.products = state.products.filter(p => p.id !== productId);
    localStorage.setItem('nk_products', JSON.stringify(state.products));
    renderAdminPage();
    showToast('Product deleted successfully', 'success');
  }
}

// ===== TOAST NOTIFICATIONS =====
function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;

  container.appendChild(toast);

  setTimeout(() => {
    toast.style.animation = 'toastSlideIn 0.3s ease reverse';
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

// ===== UTILITY FUNCTIONS =====
function formatPrice(price) {
  return '₹' + price.toLocaleString('en-IN');
}

function renderStars(rating) {
  const fullStars = Math.floor(rating);
  const hasHalfStar = rating % 1 >= 0.5;
  let html = '';

  for (let i = 0; i < fullStars; i++) {
    html += '<span class="star">★</span>';
  }
  if (hasHalfStar) {
    html += '<span class="star">★</span>';
  }
  const emptyStars = 5 - Math.ceil(rating);
  for (let i = 0; i < emptyStars; i++) {
    html += '<span class="star" style="color: #E5E7EB;">★</span>';
  }

  return html;
}

// ===== PRODUCT CARD COMPONENT =====
function createProductCard(product) {
  const isFav = state.favourites.includes(product.id);

  return `
    <div class="product-card" onclick="navigate('product', { productId: '${product.id}' })">
      <div class="product-image-container">
        <img src="${product.image}" alt="${product.name}" class="product-image" loading="lazy" />
        ${product.discount > 0 ? `<div class="product-badge product-discount">${product.discount}% OFF</div>` : ''}
        ${product.isNew ? `<div class="product-badge product-new">NEW</div>` : ''}
        <button class="product-favourite ${isFav ? 'active' : ''}" onclick="event.stopPropagation(); toggleFavourite('${product.id}')">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="${isFav ? '#EF4444' : 'none'}" stroke="currentColor" stroke-width="2">
            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
          </svg>
        </button>
      </div>
      <div class="product-info">
        <div class="product-category">${product.category}</div>
        <div class="product-name">${product.name}</div>
        <div class="product-rating">
          <div class="stars">${renderStars(product.rating)}</div>
          <span class="rating-count">(${product.reviews})</span>
        </div>
        <div class="product-price">
          <span class="current-price">${formatPrice(product.price)}</span>
          ${product.originalPrice > product.price ? `
            <span class="original-price">${formatPrice(product.originalPrice)}</span>
            <span class="discount-percentage">${product.discount}% off</span>
          ` : ''}
        </div>
        <div class="stock-status ${product.inStock ? 'in-stock' : 'out-of-stock'}">
          ${product.inStock ? '✓ In Stock' : '✗ Out of Stock'}
        </div>
      </div>
    </div>
  `;
}

// ===== HOME PAGE =====
function renderHomePage() {
  renderBanners();
  renderCategoriesSection();
  renderTrendingSection();
  renderAIRecommendations();
  renderProductsSection();
}

function renderBanners() {
  const bannerHTML = `
    <section class="hero-banner">
      ${state.banners.map((banner, index) => `
        <div class="banner-slide ${index === state.currentBanner ? 'active' : index < state.currentBanner ? 'prev' : 'next'}">
          <img src="${banner.image}" alt="${banner.title}" class="banner-image" />
          <div class="banner-overlay ${banner.gradient}"></div>
          <div class="banner-content">
            <span class="banner-tag">${banner.tag}</span>
            <h1 class="banner-title">${banner.title}</h1>
            <p class="banner-subtitle">${banner.subtitle}</p>
            <button class="banner-btn" onclick="navigate('category-products', { category: '${banner.tag}' })">
              Shop Now
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>
              </svg>
            </button>
          </div>
        </div>
      `).join('')}

      <div class="banner-controls">
        <button class="banner-control-btn" onclick="event.stopPropagation(); state.currentBanner = (state.currentBanner - 1 + state.banners.length) % state.banners.length; renderBanners();">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M19 12H5M12 19l-7-7 7-7"/>
          </svg>
        </button>
        <button class="banner-control-btn" onclick="event.stopPropagation(); state.currentBanner = (state.currentBanner + 1) % state.banners.length; renderBanners();">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M5 12h14M12 5l7 7-7 7"/>
          </svg>
        </button>
      </div>

      <div class="banner-dots">
        ${state.banners.map((_, index) => `
          <button class="banner-dot ${index === state.currentBanner ? 'active' : ''}" onclick="state.currentBanner = ${index}; renderBanners();"></button>
        `).join('')}
      </div>
    </section>
  `;

  const homeContent = document.getElementById('homeContent');
  const existingBanner = homeContent.querySelector('.hero-banner');
  if (existingBanner) {
    existingBanner.outerHTML = bannerHTML;
  } else {
    homeContent.insertAdjacentHTML('afterbegin', bannerHTML);
  }
}

function renderCategoriesSection() {
  const html = `
    <div class="page-container">
      <section style="margin-bottom: 2rem;">
        <div class="section-header">
          <h2 class="section-title">Categories</h2>
          <button class="section-link" onclick="navigate('categories', { category: 'All' })">
            View All
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>
            </svg>
          </button>
        </div>
        <div style="display: flex; gap: 0.75rem; overflow-x: auto; padding-bottom: 0.5rem;" class="scrollbar-hide">
          ${state.categories.map(cat => `
            <button onclick="navigate('categories', { category: '${cat.name}' })" style="flex-shrink: 0; display: flex; flex-direction: column; align-items: center; gap: 0.5rem; cursor: pointer; background: none; border: none;">
              <div style="width: 64px; height: 64px; border-radius: 16px; overflow: hidden; border: 2px solid transparent; transition: all 0.3s ease;">
                <img src="${cat.image}" alt="${cat.name}" style="width: 100%; height: 100%; object-fit: cover;" />
              </div>
              <div style="text-align: center;">
                <div style="font-size: 1.25rem;">${cat.icon}</div>
                <span style="font-size: 0.75rem; color: var(--text-secondary); font-weight: 500;">${cat.name}</span>
              </div>
            </button>
          `).join('')}
        </div>
      </section>
    </div>
  `;

  const homeContent = document.getElementById('homeContent');
  const existingSection = homeContent.querySelector('.page-container');
  if (existingSection) {
    homeContent.innerHTML = homeContent.querySelector('.hero-banner').outerHTML + html +
      (homeContent.querySelector('[data-section="trending"]')?.outerHTML || '') +
      (homeContent.querySelector('[data-section="ai"]')?.outerHTML || '') +
      (homeContent.querySelector('[data-section="products"]')?.outerHTML || '');
  } else {
    homeContent.insertAdjacentHTML('beforeend', html);
  }
}

function renderTrendingSection() {
  const trendingProducts = state.products.filter(p => p.isTrending).slice(0, 4);

  if (state.searchQuery) return;

  const html = `
    <div class="page-container" data-section="trending">
      <section style="margin-bottom: 2rem;">
        <div class="section-header">
          <h2 class="section-title">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#F97316" stroke-width="2">
              <polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>
            </svg>
            Trending Now
          </h2>
        </div>
        <div class="grid-2">
          ${trendingProducts.map(p => createProductCard(p)).join('')}
        </div>
      </section>
    </div>
  `;

  const homeContent = document.getElementById('homeContent');
  const existingSection = homeContent.querySelector('[data-section="trending"]');
  if (existingSection) {
    existingSection.outerHTML = html;
  } else {
    homeContent.insertAdjacentHTML('beforeend', html);
  }
}

function renderAIRecommendations() {
  const aiProducts = state.products.filter(p => p.rating >= 4.7).slice(0, 4);

  if (state.searchQuery) return;

  const html = `
    <div class="page-container" data-section="ai">
      <section style="margin-bottom: 2rem;">
        <div style="background: linear-gradient(135deg, #9333EA 0%, #2563EB 50%, #4F46E5 100%); border-radius: 16px; padding: 1.5rem; margin-bottom: 1rem;">
          <div style="display: flex; align-items: center; gap: 1rem;">
            <div style="width: 40px; height: 40px; background: rgba(255,255,255,0.2); border-radius: 12px; display: flex; align-items: center; justify-content: center;">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
              </svg>
            </div>
            <div>
              <h2 style="color: white; font-size: 1.125rem; font-weight: 700; margin-bottom: 0.25rem;">AI Picks For You</h2>
              <p style="color: rgba(255,255,255,0.8); font-size: 0.75rem;">Personalized recommendations based on your taste</p>
            </div>
          </div>
        </div>
        <div class="grid-2">
          ${aiProducts.map(p => createProductCard(p)).join('')}
        </div>
      </section>
    </div>
  `;

  const homeContent = document.getElementById('homeContent');
  const existingSection = homeContent.querySelector('[data-section="ai"]');
  if (existingSection) {
    existingSection.outerHTML = html;
  } else {
    homeContent.insertAdjacentHTML('beforeend', html);
  }
}

function renderProductsSection() {
  const categories = ['All', ...state.categories.map(c => c.name)];

  let filteredProducts = state.products.filter(p => {
    const matchCat = state.activeCategory === 'All' || p.category === state.activeCategory;
    const matchSearch = !state.searchQuery ||
      p.name.toLowerCase().includes(state.searchQuery.toLowerCase()) ||
      p.category.toLowerCase().includes(state.searchQuery.toLowerCase()) ||
      p.tags.some(t => t.toLowerCase().includes(state.searchQuery.toLowerCase()));
    return matchCat && matchSearch;
  });

  // Apply sorting
  if (state.sortBy === 'price-asc') {
    filteredProducts.sort((a, b) => a.price - b.price);
  } else if (state.sortBy === 'price-desc') {
    filteredProducts.sort((a, b) => b.price - a.price);
  } else if (state.sortBy === 'rating') {
    filteredProducts.sort((a, b) => b.rating - a.rating);
  } else if (state.sortBy === 'discount') {
    filteredProducts.sort((a, b) => b.discount - a.discount);
  }

  const html = `
    <div class="page-container" data-section="products">
      <section>
        <div class="filter-section">
          <div class="filter-info">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#9333EA" stroke-width="2">
              <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>
            </svg>
            <h2 class="section-title" style="margin: 0;">
              ${state.searchQuery ? `Results for "${state.searchQuery}"` : 'All Products'}
            </h2>
            <span style="font-size: 0.75rem; color: var(--text-tertiary);">(${filteredProducts.length})</span>
          </div>
          <div style="display: flex; align-items: center; gap: 0.5rem;">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--text-tertiary)" stroke-width="2">
              <line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/>
              <line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/>
              <line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/>
            </svg>
            <select class="sort-select" value="${state.sortBy}" onchange="state.sortBy = this.value; renderProductsSection();">
              <option value="default">Default</option>
              <option value="price-asc">Price: Low to High</option>
              <option value="price-desc">Price: High to Low</option>
              <option value="rating">Top Rated</option>
              <option value="discount">Best Discount</option>
            </select>
          </div>
        </div>

        <div class="category-pills">
          ${categories.map(cat => `
            <button class="category-pill ${state.activeCategory === cat ? 'active' : ''}" onclick="state.activeCategory = '${cat}'; renderProductsSection();">
              ${cat}
            </button>
          `).join('')}
        </div>

        ${filteredProducts.length === 0 ? `
          <div class="empty-state">
            <div class="empty-icon">🔍</div>
            <h3 class="empty-title">No products found</h3>
            <p class="empty-description">Try different keywords or categories</p>
            <button class="btn-primary" onclick="state.searchQuery = ''; state.activeCategory = 'All'; updateUI(); renderProductsSection();">
              Clear Filters
            </button>
          </div>
        ` : `
          <div class="grid-2">
            ${filteredProducts.map(p => createProductCard(p)).join('')}
          </div>
        `}
      </section>
    </div>
  `;

  const homeContent = document.getElementById('homeContent');
  const existingSection = homeContent.querySelector('[data-section="products"]');
  if (existingSection) {
    existingSection.outerHTML = html;
  } else {
    homeContent.insertAdjacentHTML('beforeend', html);
  }
}

// ===== CATEGORIES PAGE =====
function renderCategoriesPage() {

  const filteredProducts =
    state.activeCategory === 'All'
      ? state.products
      : state.products.filter(p => p.category === state.activeCategory);

  const content = `
    <div class="grid-3">
      ${state.categories.map(cat => `
        <div class="category-card" onclick="navigate('categories', { category: '${cat.name}' })">
          <img src="${cat.image}" alt="${cat.name}" class="category-image" />
          <div class="category-icon">${cat.icon}</div>
          <div class="category-name">${cat.name}</div>
          <div class="category-count">${state.products.filter(p => p.category === cat.name).length} products</div>
        </div>
      `).join('')}
    </div>

    <h2 style="margin: 20px 0;">${state.activeCategory === 'All' ? 'All Products' : `${state.activeCategory} Products`}</h2>

    <div class="grid-2">
      ${
        filteredProducts.length > 0
          ? filteredProducts.map(p => createProductCard(p)).join('')
          : `<p>No products found</p>`
      }
    </div>
  `;

  document.getElementById('categoriesContent').innerHTML = content;
}

let editingCategoryId = null;

function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function openCategoryModal(categoryId = null) {
  editingCategoryId = categoryId;
  const modal = document.getElementById('categoryModal');
  const title = document.getElementById('categoryModalTitle');

  if (categoryId) {
    title.textContent = 'Edit Category';
    const category = state.categories.find(c => c.id === categoryId);
    if (category) {
      document.getElementById('categoryName').value = category.name;
      document.getElementById('categoryIcon').value = category.icon;
      document.getElementById('categoryImageFile').value = '';
    }
  } else {
    title.textContent = 'Add New Category';
    document.getElementById('categoryForm').reset();
  }

  modal.classList.add('show');
}

function closeCategoryModal() {
  document.getElementById('categoryModal').classList.remove('show');
  editingCategoryId = null;
}

async function handleCategoryFormSubmit(e) {
  e.preventDefault();

  const name = document.getElementById('categoryName').value.trim();
  const icon = document.getElementById('categoryIcon').value.trim() || '🗂️';
  const fileInput = document.getElementById('categoryImageFile');
  const file = fileInput.files && fileInput.files[0];
  let image = '';

  if (!name) {
    showToast('Category name is required', 'error');
    return;
  }

  if (file) {
    try {
      image = await readFileAsDataURL(file);
    } catch (error) {
      console.error('Image read error', error);
      showToast('Unable to read the selected image', 'error');
      return;
    }
  }

  if (editingCategoryId) {
    const category = state.categories.find(c => c.id === editingCategoryId);
    if (category) {
      const oldName = category.name;
      category.name = name;
      category.icon = icon;
      if (image) {
        category.image = image;
      }

      if (oldName !== name) {
        state.products.forEach(p => {
          if (p.category === oldName) {
            p.category = name;
          }
        });
      }
      showToast('Category updated successfully', 'success');
    }
  } else {
    const newCategory = {
      id: 'cat' + Date.now(),
      name,
      icon,
      image: image || 'https://images.unsplash.com/photo-1512436991641-6745cdb1723f?auto=format&fit=crop&w=300&q=80',
      productCount: 0
    };
    state.categories.push(newCategory);
    showToast('Category added successfully', 'success');
  }

  localStorage.setItem('nk_categories', JSON.stringify(state.categories));
  localStorage.setItem('nk_products', JSON.stringify(state.products));
  closeCategoryModal();
  renderAdminPage();
}

function deleteCategory(categoryId) {
  const category = state.categories.find(c => c.id === categoryId);
  if (!category) return;

  const relatedProducts = state.products.filter(p => p.category === category.name);
  if (relatedProducts.length > 0) {
    showToast('Remove or reassign products before deleting this category', 'error');
    return;
  }

  if (confirm('Delete this category?')) {
    state.categories = state.categories.filter(c => c.id !== categoryId);
    localStorage.setItem('nk_categories', JSON.stringify(state.categories));
    renderAdminPage();
    showToast('Category deleted successfully', 'success');
  }
}

// ===== PRODUCT DETAIL PAGE =====
function renderProductDetailPage() {
  const product = state.products.find(p => p.id === state.currentProductId);
  const isOutOfStock = !product.inStock;
  if (!product) {
    document.getElementById('productDetailContent').innerHTML = '<div class="empty-state"><h3>Product not found</h3></div>';
    return;
  }

  addRecentlyViewed(product.id);

  const productReviews = state.reviews.filter(r => r.productId === product.id);
  const isFav = state.favourites.includes(product.id);
  const hasDeliveredOrder = state.isLoggedIn && hasDeliveredOrderForProduct(product.id);
  const hasReviewed = state.isLoggedIn && hasPostedReviewForProduct(product.id);

  const reviewForm = hasDeliveredOrder && !hasReviewed ? `
    <div style="margin-top: 2rem; padding: 1.5rem; background: var(--bg-secondary); border: 1px solid var(--border-color); border-radius: 16px;">
      <h3 style="font-size: 1.25rem; font-weight: 700; margin-bottom: 1rem; color: var(--text-primary);">Write a Review</h3>
      <form id="reviewForm" onsubmit="submitReview(event, '${product.id}')">
        <div class="form-group">
          <label>Rating</label>
          <select id="reviewRating" required>
            <option value="5">5 - Excellent</option>
            <option value="4">4 - Very good</option>
            <option value="3">3 - Good</option>
            <option value="2">2 - Fair</option>
            <option value="1">1 - Poor</option>
          </select>
        </div>
        <div class="form-group">
          <label>Review</label>
          <textarea id="reviewComment" rows="4" required></textarea>
        </div>
        <button type="submit" class="btn-primary btn-block">Submit Review</button>
      </form>
    </div>
  ` : hasReviewed ? `
    <div style="margin-top: 2rem; padding: 1.5rem; background: rgba(16, 185, 129, 0.08); border-radius: 16px; color: var(--text-primary);">
      You have already submitted a review for this product.
    </div>
  ` : state.isLoggedIn ? `
    <div style="margin-top: 2rem; padding: 1.5rem; background: rgba(248, 113, 113, 0.08); border-radius: 16px; color: var(--text-primary);">
      Reviews are available only after delivery of your order.
    </div>
  ` : `
    <div style="margin-top: 2rem; padding: 1.5rem; background: rgba(59, 130, 246, 0.08); border-radius: 16px; color: var(--text-primary);">
      Login to write a review after delivery.
    </div>
  `;

  const content = `
    <div style="max-width: 1280px; margin: 0 auto;">
      <div style="display: grid; grid-template-columns: 1fr; gap: 2rem; padding: 1rem;">
        <div>
          <div style="position: relative; width: 100%; max-width: 500px; margin: 0 auto; border-radius: 20px; overflow: hidden; background: var(--bg-tertiary);">
            <img src="${product.image}" alt="${product.name}" style="width: 100%; height: auto; display: block;" />
            <button class="product-favourite ${isFav ? 'active' : ''}" style="position: absolute; top: 1rem; right: 1rem; width: 44px; height: 44px;" onclick="toggleFavourite('${product.id}')">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="${isFav ? '#EF4444' : 'none'}" stroke="currentColor" stroke-width="2">
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
              </svg>
            </button>
          </div>

          ${product.images && product.images.length > 1 ? `
            <div style="display: flex; gap: 0.5rem; margin-top: 1rem; overflow-x: auto;" class="scrollbar-hide">
              ${product.images.map(img => `
                <img src="${img}" alt="${product.name}" style="width: 80px; height: 80px; border-radius: 12px; object-fit: cover; cursor: pointer; border: 2px solid var(--border-color);" />
              `).join('')}
            </div>
          ` : ''}
        </div>

        <div style="padding: 1rem;">
          <div style="display: inline-block; padding: 0.375rem 0.75rem; background: rgba(147, 51, 234, 0.1); color: #9333EA; border-radius: 8px; font-size: 0.75rem; font-weight: 600; margin-bottom: 0.75rem;">
            ${product.category}
          </div>

          <h1 style="font-size: 1.75rem; font-weight: 700; margin-bottom: 0.75rem; color: var(--text-primary);">
            ${product.name}
          </h1>

          <div style="display: flex; align-items: center; gap: 1rem; margin-bottom: 1rem;">
            <div style="display: flex; align-items: center; gap: 0.5rem;">
              <div class="stars" style="font-size: 1rem;">${renderStars(product.rating)}</div>
              <span style="font-size: 1rem; font-weight: 600;">${product.rating}</span>
            </div>
            <span style="color: var(--text-secondary); font-size: 0.875rem;">${product.reviews} reviews</span>
          </div>

          <div style="display: flex; align-items: center; gap: 1rem; margin-bottom: 1.5rem;">
            <span style="font-size: 2rem; font-weight: 700; color: var(--text-primary);">${formatPrice(product.price)}</span>
            ${product.originalPrice > product.price ? `
              <span style="font-size: 1.25rem; color: var(--text-tertiary); text-decoration: line-through;">${formatPrice(product.originalPrice)}</span>
              <span style="padding: 0.375rem 0.75rem; background: rgba(16, 185, 129, 0.1); color: #10B981; border-radius: 8px; font-size: 0.875rem; font-weight: 600;">
                ${product.discount}% OFF
              </span>
            ` : ''}
          </div>

          <p style="color: var(--text-secondary); line-height: 1.7; margin-bottom: 1.5rem; font-size: 0.9375rem;">
            ${product.description}
          </p>

          <div style="margin-bottom: 1.5rem;">
            <div style="font-size: 0.875rem; font-weight: 600; margin-bottom: 0.5rem; color: var(--text-primary);">Tags:</div>
            <div style="display: flex; flex-wrap: wrap; gap: 0.5rem;">
              ${product.tags.map(tag => `
                <span style="padding: 0.375rem 0.75rem; background: var(--bg-tertiary); border-radius: 8px; font-size: 0.75rem; color: var(--text-secondary);">
                  #${tag}
                </span>
              `).join('')}
            </div>
          </div>

          <div style="padding: 1rem; background: ${product.inStock ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)'}; border-radius: 12px; margin-bottom: 1.5rem;">
            <span style="font-weight: 600; color: ${product.inStock ? '#10B981' : '#EF4444'};">
              ${product.inStock ? '✓ In Stock - Ready to ship' : '✗ Out of Stock'}
            </span>
          </div>

          <div style="display: flex; gap: 0.75rem; flex-wrap: wrap;">
            ${product.inStock ? `
              <button class="btn-secondary" style="flex: 1; min-width: 200px;"
                onclick="addToCart(${JSON.stringify(product).replace(/"/g, '&quot;')}, 1); navigate('checkout');">
                Buy Now
              </button>
              <button class="btn-primary"
                onclick="addToCart(${JSON.stringify(product).replace(/"/g, '&quot;')}, 1)">
                Add to Cart
              </button>
            ` : `
              <button class="btn-secondary" style="flex: 1; min-width: 200px; opacity: 0.6; cursor: not-allowed;" disabled>
                Out of Stock
              </button>
            `}
          </div>
        </div>
      </div>

      ${reviewForm}
      ${productReviews.length > 0 ? `
        <div style="padding: 2rem 1rem; border-top: 1px solid var(--border-color); margin-top: 2rem;">
          <h2 style="font-size: 1.5rem; font-weight: 700; margin-bottom: 1.5rem; color: var(--text-primary);">Customer Reviews</h2>
          <div style="display: flex; flex-direction: column; gap: 1rem;">
            ${productReviews.map(review => `
              <div style="padding: 1.5rem; background: var(--bg-secondary); border: 1px solid var(--border-color); border-radius: 16px;">
                <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 0.75rem;">
                  <div>
                    <div style="font-weight: 600; color: var(--text-primary); margin-bottom: 0.25rem;">${review.username}</div>
                    <div class="stars">${renderStars(review.rating)}</div>
                  </div>
                  <div style="font-size: 0.75rem; color: var(--text-tertiary);">${review.date}</div>
                </div>
                <p style="color: var(--text-secondary); line-height: 1.6;">${review.comment}</p>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}
    </div>
  `;

  document.getElementById('productDetailContent').innerHTML = content;
}

// ===== CART PAGE =====
function renderCartPage() {
  document.getElementById('cartItemCount').textContent = `${state.cart.length} item${state.cart.length !== 1 ? 's' : ''}`;

  if (state.cart.length === 0) {
    document.getElementById('cartContent').innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">🛒</div>
        <h3 class="empty-title">Your cart is empty</h3>
        <p class="empty-description">Add some products to get started</p>
        <button class="btn-primary" onclick="navigate('home')">Start Shopping</button>
      </div>
    `;
    return;
  }

  const subtotal = state.cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
  const savings = state.cart.reduce((sum, item) => sum + (item.product.originalPrice - item.product.price) * item.quantity, 0);
  const total = subtotal;

  const content = `
    <div style="display: grid; grid-template-columns: 1fr; gap: 1.5rem;">
      <div>
        ${state.cart.map(item => `
          <div class="cart-item">
            <img src="${item.product.image}" alt="${item.product.name}" class="cart-item-image" />
            <div class="cart-item-details">
              <div class="cart-item-name">${item.product.name}</div>
              <div class="cart-item-category">${item.product.category}</div>
              <div class="cart-item-price">${formatPrice(item.product.price)} × ${item.quantity} = ${formatPrice(item.product.price * item.quantity)}</div>
            </div>
            <div class="cart-item-actions">
              <div class="quantity-control">
                <button class="quantity-btn" onclick="updateQuantity('${item.product.id}', ${item.quantity - 1})">−</button>
                <span class="quantity-value">${item.quantity}</span>
                <button class="quantity-btn" onclick="updateQuantity('${item.product.id}', ${item.quantity + 1})">+</button>
              </div>
              <button class="remove-btn" onclick="removeFromCart('${item.product.id}')">Remove</button>
            </div>
          </div>
        `).join('')}
      </div>

      <div class="cart-summary">
        <h3>Order Summary</h3>
        <div class="summary-row">
          <span class="summary-label">Subtotal</span>
          <span class="summary-value">${formatPrice(subtotal)}</span>
        </div>
        <div class="summary-row">
          <span class="summary-label">Savings</span>
          <span class="summary-value" style="color: var(--success-color);">-${formatPrice(savings)}</span>
        </div>
        <div class="summary-row">
          <span class="summary-label">Delivery</span>
          <span class="summary-value" style="color: var(--success-color);">FREE</span>
        </div>
        <div class="summary-divider"></div>
        <div class="summary-total">
          <span>Total</span>
          <span>${formatPrice(total)}</span>
        </div>
        <button class="btn-primary btn-block" onclick="navigate('checkout')">Proceed to Checkout</button>
      </div>
    </div>
  `;

  document.getElementById('cartContent').innerHTML = content;
}

// ===== CHECKOUT PAGE =====
function renderCheckoutPage() {
  if (state.cart.length === 0) {
    document.getElementById('checkoutContent').innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">🛒</div>
        <h3 class="empty-title">Your cart is empty</h3>
        <p class="empty-description">Add some products to checkout</p>
        <button class="btn-primary" onclick="navigate('home')">Start Shopping</button>
      </div>
    `;
    return;
  }

  const total = state.cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0);

  const content = `
    <div style="display: grid; grid-template-columns: 1fr; gap: 2rem;">
      <div>
        <h3 style="font-size: 1.125rem; font-weight: 700; margin-bottom: 1rem; color: var(--text-primary);">Delivery Information</h3>
        <form id="checkoutForm" onsubmit="handleCheckout(event)">
          <div class="form-group">
            <label>Full Name</label>
            <input type="text" id="checkoutName" required />
          </div>
          <div class="form-group">
            <label>Phone Number</label>
            <input type="tel" id="checkoutPhone" required />
          </div>
          <div class="form-group">
            <label>Delivery Address</label>
            <textarea id="checkoutAddress" rows="3" required></textarea>
          </div>

          <h3 style="font-size: 1.125rem; font-weight: 700; margin: 2rem 0 1rem; color: var(--text-primary);">Payment Method</h3>
          <div style="display: flex; flex-direction: column; gap: 0.75rem; margin-bottom: 1.5rem;">
            <label style="display: flex; align-items: center; gap: 0.75rem; padding: 1rem; border: 2px solid var(--border-color); border-radius: 12px; cursor: pointer; transition: all 0.2s ease;">
              <input type="radio" name="payment" value="Google Pay" checked style="width: 20px; height: 20px; accent-color: var(--primary-color);" />
              <div>
                <div style="font-weight: 600; color: var(--text-primary);">Google Pay</div>
                <div style="font-size: 0.75rem; color: var(--text-secondary);">Fast & Secure UPI Payment</div>
              </div>
            </label>
            <label style="display: flex; align-items: center; gap: 0.75rem; padding: 1rem; border: 2px solid var(--border-color); border-radius: 12px; cursor: pointer; transition: all 0.2s ease;">
              <input type="radio" name="payment" value="Cash on Delivery" style="width: 20px; height: 20px; accent-color: var(--primary-color);" />
              <div>
                <div style="font-weight: 600; color: var(--text-primary);">Cash on Delivery</div>
                <div style="font-size: 0.75rem; color: var(--text-secondary);">Pay when you receive</div>
              </div>
            </label>
          </div>

          <button type="submit" class="btn-primary btn-block">Place Order - ${formatPrice(total)}</button>
        </form>
      </div>

      <div>
        <h3 style="font-size: 1.125rem; font-weight: 700; margin-bottom: 1rem; color: var(--text-primary);">Order Items</h3>
        ${state.cart.map(item => `
          <div style="display: flex; gap: 0.75rem; padding: 0.75rem; background: var(--bg-secondary); border: 1px solid var(--border-color); border-radius: 12px; margin-bottom: 0.75rem;">
            <img src="${item.product.image}" alt="${item.product.name}" style="width: 60px; height: 60px; border-radius: 8px; object-fit: cover;" />
            <div style="flex: 1;">
              <div style="font-size: 0.875rem; font-weight: 600; margin-bottom: 0.25rem; color: var(--text-primary);">${item.product.name}</div>
              <div style="font-size: 0.75rem; color: var(--text-secondary);">Qty: ${item.quantity}</div>
            </div>
            <div style="font-weight: 600; color: var(--text-primary);">${formatPrice(item.product.price * item.quantity)}</div>
          </div>
        `).join('')}
      </div>
    </div>
  `;

  document.getElementById('checkoutContent').innerHTML = content;
}

function handleCheckout(e) {
  e.preventDefault();

  const name = document.getElementById('checkoutName').value.trim();
  const phone = document.getElementById('checkoutPhone').value.trim();
  const address = document.getElementById('checkoutAddress').value.trim();
  const paymentMethod = document.querySelector('input[name="payment"]:checked').value;

  const order = placeOrder(address, phone, name, paymentMethod);

  if (order) {
    showToast(`Order ${order.id} placed successfully!`, 'success');
    navigate('orders');
  }
}

// ===== FAVOURITES PAGE =====
function renderFavouritesPage() {
  document.getElementById('favouritesCount').textContent = `${state.favourites.length} item${state.favourites.length !== 1 ? 's' : ''}`;

  if (state.favourites.length === 0) {
    document.getElementById('favouritesContent').innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">💜</div>
        <h3 class="empty-title">No favourites yet</h3>
        <p class="empty-description">Start adding products to your favourites</p>
        <button class="btn-primary" onclick="navigate('home')">Browse Products</button>
      </div>
    `;
    return;
  }

  const favouriteProducts = state.products.filter(p => state.favourites.includes(p.id));

  const content = `
    <div class="grid-2">
      ${favouriteProducts.map(p => createProductCard(p)).join('')}
    </div>
  `;

  document.getElementById('favouritesContent').innerHTML = content;
}

// ===== ORDERS PAGE =====
function renderOrdersPage() {
  if (!state.isLoggedIn) {
    document.getElementById('ordersCount').textContent = '0 orders';
    document.getElementById('ordersContent').innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">🔒</div>
        <h3 class="empty-title">Please login to see your orders</h3>
        <p class="empty-description">Orders are linked to your account.</p>
        <button class="btn-primary" onclick="navigate('login')">Login</button>
      </div>
    `;
    return;
  }

  // Get all items user ordered with their order status
  const userOrderItems = [];
  state.orders.forEach(order => {
    if (order.customer === state.currentUser) {
      order.items.forEach(item => {
        userOrderItems.push({
          ...item,
          orderId: order.id,
          orderStatus: order.status,
          orderDate: order.date,
          estimatedDelivery: order.estimatedDelivery
        });
      });
    }
  });

  document.getElementById('ordersCount').textContent = `${userOrderItems.length} item${userOrderItems.length !== 1 ? 's' : ''}`;

  if (userOrderItems.length === 0) {
    document.getElementById('ordersContent').innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">📦</div>
        <h3 class="empty-title">No orders yet</h3>
        <p class="empty-description">Place your first order to see it here</p>
        <button class="btn-primary" onclick="navigate('home')">Start Shopping</button>
      </div>
    `;
    return;
  }

  const getStatusClass = (status) => {
    const map = {
      'Ordered': 'status-ordered',
      'Packed': 'status-packed',
      'Shipped': 'status-shipped',
      'Delivered': 'status-delivered'
    };
    return map[status] || 'status-ordered';
  };

  const getStatusIcon = (status) => {
    const map = {
      'Ordered': '📝',
      'Packed': '📦',
      'Shipped': '🚚',
      'Delivered': '✅'
    };
    return map[status] || '📝';
  };

  const content = userOrderItems.map(item => {
    const isDelivered = item.orderStatus === 'Delivered';
    const canReview = isDelivered && !hasPostedReviewForProduct(item.product.id);
    const hasReviewed = isDelivered && hasPostedReviewForProduct(item.product.id);

    const reviewSectionHtml = canReview ? `
      <form onsubmit="submitReview(event, '${item.product.id}')" style="margin-top: 1rem; padding: 1rem; background: var(--bg-tertiary); border-radius: 12px;">
        <div style="font-size: 0.875rem; font-weight: 600; margin-bottom: 0.75rem; color: var(--text-primary);">Write a Review</div>
        <div style="display: flex; gap: 0.5rem; margin-bottom: 0.75rem;">
          <select id="reviewRating" required style="flex: 1; padding: 0.5rem; border: 1px solid var(--border-color); border-radius: 8px; background: var(--bg-primary); color: var(--text-primary); font-size: 0.75rem;">
            <option value="5">5 - Excellent</option>
            <option value="4">4 - Very good</option>
            <option value="3">3 - Good</option>
            <option value="2">2 - Fair</option>
            <option value="1">1 - Poor</option>
          </select>
        </div>
        <textarea id="reviewComment" required placeholder="Share your experience..." style="width: 100%; padding: 0.75rem; border: 1px solid var(--border-color); border-radius: 8px; background: var(--bg-primary); color: var(--text-primary); font-size: 0.75rem; font-family: inherit; resize: none;" rows="3"></textarea>
        <button type="submit" class="btn-primary" style="width: 100%; margin-top: 0.75rem; font-size: 0.75rem; padding: 0.5rem;">Submit Review</button>
      </form>
    ` : hasReviewed ? `
      <div style="margin-top: 1rem; padding: 0.75rem; background: rgba(16, 185, 129, 0.1); border-radius: 12px; font-size: 0.75rem; color: var(--success-color); font-weight: 600; text-align: center;">
        ✓ Review submitted
      </div>
    ` : '';

    return `
      <div style="padding: 1.25rem; background: var(--bg-secondary); border: 1px solid var(--border-color); border-radius: 16px; margin-bottom: 1rem;">
        <div style="display: flex; gap: 1rem; margin-bottom: 1rem;">
          <img src="${item.product.image}" alt="${item.product.name}" style="width: 100px; height: 100px; border-radius: 12px; object-fit: cover;" />
          <div style="flex: 1;">
            <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 0.5rem;">
              <div>
                <div style="font-weight: 600; font-size: 1rem; color: var(--text-primary); margin-bottom: 0.25rem;">${item.product.name}</div>
                <div style="font-size: 0.75rem; color: var(--text-secondary);">Order: ${item.orderId}</div>
              </div>
              <div style="text-align: right;">
                <div class="order-status ${getStatusClass(item.orderStatus)}" style="display: inline-block;">${item.orderStatus}</div>
                <div style="font-size: 0.75rem; color: var(--text-tertiary); margin-top: 0.25rem;">${getStatusIcon(item.orderStatus)} ${item.orderStatus === 'Delivered' ? 'Delivered' : 'Est: ' + item.estimatedDelivery}</div>
              </div>
            </div>
            <div style="display: flex; gap: 1rem; font-size: 0.875rem; color: var(--text-secondary); margin-bottom: 0.75rem;">
              <div>Qty: <strong>${item.quantity}</strong></div>
              <div>Price: <strong>${formatPrice(item.product.price)}</strong></div>
              <div>Total: <strong>${formatPrice(item.product.price * item.quantity)}</strong></div>
            </div>
            <div style="display: flex; gap: 0.5rem;">
              <button class="btn-secondary" style="font-size: 0.75rem; padding: 0.45rem 0.75rem;" onclick="navigate('product', { productId: '${item.product.id}' })">
                View Product
              </button>
              ${isDelivered ? `
                <button class="btn-primary" style="font-size: 0.75rem; padding: 0.45rem 0.75rem;" onclick="document.getElementById('reviewForm-${item.product.id}').scrollIntoView({ behavior: 'smooth' });">
                  ${canReview ? 'Write Review' : 'View Reviews'}
                </button>
              ` : ''}
            </div>
          </div>
        </div>
        <div id="reviewForm-${item.product.id}">
          ${reviewSectionHtml}
        </div>
      </div>
    `;
  }).join('');

  document.getElementById('ordersContent').innerHTML = content;
}


// ===== RECENTLY VIEWED PAGE =====
function renderRecentlyViewedPage() {
  document.getElementById('recentlyViewedCount').textContent = `${state.recentlyViewed.length} product${state.recentlyViewed.length !== 1 ? 's' : ''}`;

  if (state.recentlyViewed.length === 0) {
    document.getElementById('recentlyViewedContent').innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">👀</div>
        <h3 class="empty-title">No recently viewed products</h3>
        <p class="empty-description">Products you view will appear here</p>
        <button class="btn-primary" onclick="navigate('home')">Browse Products</button>
      </div>
    `;
    return;
  }

  const recentProducts = state.recentlyViewed
    .map(id => state.products.find(p => p.id === id))
    .filter(p => p);

  const content = `
    <div class="grid-2">
      ${recentProducts.map(p => createProductCard(p)).join('')}
    </div>
  `;

  document.getElementById('recentlyViewedContent').innerHTML = content;
}

// ===== NOTIFICATIONS PAGE =====
function renderNotificationsPage() {
  document.getElementById('notificationsCount').textContent = `${state.notifications.length} notification${state.notifications.length !== 1 ? 's' : ''}`;

  if (state.notifications.length === 0) {
    document.getElementById('notificationsContent').innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">🔔</div>
        <h3 class="empty-title">No notifications</h3>
        <p class="empty-description">You're all caught up!</p>
      </div>
    `;
    return;
  }

  const content = state.notifications.map(notif => `
    <div class="notification-card ${notif.read ? '' : 'unread'}" onclick="markNotificationRead('${notif.id}')">
      <div class="notification-header">
        <div style="display: flex; align-items: center;">
          <div class="notification-title">${notif.title}</div>
          ${!notif.read ? '<div class="notification-badge-dot"></div>' : ''}
        </div>
        <div class="notification-time">${notif.time}</div>
      </div>
      <div class="notification-message">${notif.message}</div>
    </div>
  `).join('');

  document.getElementById('notificationsContent').innerHTML = content;
}

// ===== LOGIN PAGE =====
function renderLoginPage() {
  // Already rendered in HTML, just ensure forms are reset
  document.getElementById('loginForm').reset();
  document.getElementById('signupForm').reset();
}

// ===== ADMIN PAGE =====
function renderAdminPage() {
  if (!state.isAdmin) {
    navigate('login');
    showToast('Admin access required', 'error');
    return;
  }

  const content = `
    <div class="admin-tabs">
      <button class="admin-tab active" onclick="switchAdminTab('products')">Products</button>
      <button class="admin-tab" onclick="switchAdminTab('categories')">Categories</button>
      <button class="admin-tab" onclick="switchAdminTab('orders')">Orders</button>
      <button class="admin-tab" onclick="switchAdminTab('stats')">Statistics</button>
    </div>

    <div class="admin-section active" id="admin-products">
      <div class="admin-actions">
        <button class="btn-primary" onclick="openProductModal()">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right: 0.5rem;">
            <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
          </svg>
          Add New Product
        </button>
      </div>

      <div class="product-table">
        <table>
          <thead>
            <tr>
              <th>Image</th>
              <th>Name</th>
              <th>Category</th>
              <th>Price</th>
              <th>Stock</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${state.products.map(product => `
              <tr>
                <td><img src="${product.image}" alt="${product.name}" class="table-product-image" /></td>
                <td style="font-weight: 600; color: var(--text-primary);">${product.name}</td>
                <td>${product.category}</td>
                <td style="font-weight: 600; color: var(--text-primary);">${formatPrice(product.price)}</td>
                <td>
                  <span style="padding: 0.25rem 0.5rem; border-radius: 6px; font-size: 0.75rem; font-weight: 600; background: ${product.inStock ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)'}; color: ${product.inStock ? '#10B981' : '#EF4444'};">
                    ${product.inStock ? 'In Stock' : 'Out of Stock'}
                  </span>
                </td>
                <td>
                  <div class="table-actions">
                    <button class="table-btn table-btn-edit" onclick="openProductModal('${product.id}')">Edit</button>
                    <button class="table-btn table-btn-delete" onclick="deleteProduct('${product.id}')">Delete</button>
                  </div>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <div class="admin-section" id="admin-categories">
      <div class="admin-actions">
        <button class="btn-primary" onclick="openCategoryModal()">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right: 0.5rem;">
            <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
          </svg>
          Add New Category
        </button>
      </div>

      <div class="product-table">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Icon</th>
              <th>Products</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${state.categories.map(category => {
              const count = state.products.filter(p => p.category === category.name).length;
              return `
                <tr>
                  <td style="font-weight: 600; color: var(--text-primary);">${category.name}</td>
                  <td>${category.icon}</td>
                  <td>${count}</td>
                  <td>
                    <div class="table-actions">
                      <button class="table-btn table-btn-edit" onclick="openCategoryModal('${category.id}')">Edit</button>
                      <button class="table-btn table-btn-delete" onclick="deleteCategory('${category.id}')">Delete</button>
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <div class="admin-section" id="admin-orders">
      <div style="display: flex; flex-direction: column; gap: 1rem;">
        ${state.orders.map(order => `
          <div class="order-card">
            <div class="order-header">
              <div>
                <div class="order-id">${order.id}</div>
                <div class="order-date">${order.date}</div>
              </div>
              <select onchange="updateOrderStatus('${order.id}', this.value)" style="padding: 0.5rem; border-radius: 8px; border: 1px solid var(--border-color); background: var(--bg-primary); color: var(--text-primary); font-size: 0.75rem; font-weight: 600; cursor: pointer;">
                <option value="Ordered" ${order.status === 'Ordered' ? 'selected' : ''}>Ordered</option>
                <option value="Packed" ${order.status === 'Packed' ? 'selected' : ''}>Packed</option>
                <option value="Shipped" ${order.status === 'Shipped' ? 'selected' : ''}>Shipped</option>
                <option value="Delivered" ${order.status === 'Delivered' ? 'selected' : ''}>Delivered</option>
              </select>
            </div>
            <div style="padding: 1rem; background: var(--bg-tertiary); border-radius: 12px; margin: 1rem 0; font-size: 0.875rem;">
              <div><strong>Customer:</strong> ${order.address.split(',')[0]}</div>
              <div><strong>Phone:</strong> ${order.phone}</div>
              <div><strong>Address:</strong> ${order.address}</div>
              <div><strong>Payment:</strong> ${order.paymentMethod}</div>
            </div>
            <div style="font-weight: 700; font-size: 1.125rem; color: var(--text-primary);">Total: ${formatPrice(order.total)}</div>
          </div>
        `).join('')}
        ${state.orders.length === 0 ? '<div class="empty-state"><div class="empty-icon">📦</div><h3 class="empty-title">No orders yet</h3></div>' : ''}
      </div>
    </div>

    <div class="admin-section" id="admin-stats">
      <div class="grid-3">
        <div style="padding: 1.5rem; background: linear-gradient(135deg, #9333EA 0%, #2563EB 100%); border-radius: 16px; color: white;">
          <div style="font-size: 0.875rem; opacity: 0.9; margin-bottom: 0.5rem;">Total Products</div>
          <div style="font-size: 2rem; font-weight: 700;">${state.products.length}</div>
        </div>
        <div style="padding: 1.5rem; background: linear-gradient(135deg, #F97316 0%, #EC4899 100%); border-radius: 16px; color: white;">
          <div style="font-size: 0.875rem; opacity: 0.9; margin-bottom: 0.5rem;">Total Orders</div>
          <div style="font-size: 2rem; font-weight: 700;">${state.orders.length}</div>
        </div>
        <div style="padding: 1.5rem; background: linear-gradient(135deg, #14B8A6 0%, #10B981 100%); border-radius: 16px; color: white;">
          <div style="font-size: 0.875rem; opacity: 0.9; margin-bottom: 0.5rem;">Total Revenue</div>
          <div style="font-size: 2rem; font-weight: 700;">${formatPrice(state.orders.reduce((sum, o) => sum + o.total, 0))}</div>
        </div>
      </div>

      <div style="margin-top: 2rem; padding: 1.5rem; background: var(--bg-secondary); border: 1px solid var(--border-color); border-radius: 16px;">
        <h3 style="font-size: 1.125rem; font-weight: 700; margin-bottom: 1rem; color: var(--text-primary);">Category Distribution</h3>
        ${state.categories.map(cat => {
          const count = state.products.filter(p => p.category === cat.name).length;
          const percentage = state.products.length > 0 ? (count / state.products.length * 100).toFixed(1) : 0;
          return `
            <div style="margin-bottom: 1rem;">
              <div style="display: flex; justify-content: space-between; margin-bottom: 0.5rem; font-size: 0.875rem;">
                <span style="font-weight: 600; color: var(--text-primary);">${cat.icon} ${cat.name}</span>
                <span style="color: var(--text-secondary);">${count} products (${percentage}%)</span>
              </div>
              <div style="height: 8px; background: var(--bg-tertiary); border-radius: 4px; overflow: hidden;">
                <div style="width: ${percentage}%; height: 100%; background: linear-gradient(90deg, #9333EA 0%, #2563EB 100%); transition: width 0.3s ease;"></div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;

  document.getElementById('adminContent').innerHTML = content;
}

function switchAdminTab(tab) {
  document.querySelectorAll('.admin-tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.admin-section').forEach(s => s.classList.remove('active'));

  event.target.classList.add('active');
  document.getElementById(`admin-${tab}`).classList.add('active');
}

// ===== START APP =====
document.addEventListener('DOMContentLoaded', initApp);
function renderCategoryProductsPage() {

  const category = state.activeCategory;

  const filtered = state.products.filter(p => p.category === category);

  document.getElementById('categoryTitle').innerText = category;

  document.getElementById('categoryProducts').innerHTML = `
    <div class="grid-2">
      ${
        filtered.length > 0
          ? filtered.map(p => createProductCard(p)).join('')
          : `<p>No products found</p>`
      }
    </div>
  `;
}
window.onpopstate = function (event) {
  if (event.state) {
    state.currentRoute = event.state.route;
    state.currentProductId = event.state.productId;
    state.activeCategory = event.state.category;

    renderCurrentPage();
    updateUI();
  }
};
// 🔍 SEARCH SUGGESTION

function getSearchKeywords() {
  const words = new Set();

  state.products.forEach(p => {
    p.name.toLowerCase().split(' ').forEach(w => words.add(w));
    words.add(p.category.toLowerCase());
  });

  return Array.from(words);
}

const searchInput = document.getElementById('navSearchInput');
const suggestionsBox = document.getElementById('searchSuggestions');

searchInput.addEventListener('input', () => {
  const value = searchInput.value.toLowerCase();

  if (!value) {
    suggestionsBox.innerHTML = '';
    return;
  }

  const keywords = getSearchKeywords();

  const filtered = keywords.filter(word =>
    word.startsWith(value)
  );

  suggestionsBox.innerHTML = filtered
    .slice(0, 5)
    .map(word => `<div onclick="selectSuggestion('${word}')">${word}</div>`)
    .join('');
});
function selectSuggestion(text) {
  document.getElementById('navSearchInput').value = text;

  const mobileInput = document.getElementById('mobileSearchInput');
  if (mobileInput) mobileInput.value = text;

  document.getElementById('searchSuggestions').innerHTML = '';

  navigate('search', { search: text }); // 🔥 MAIN CHANGE
}
function renderSearchPage() {
  const query = state.searchQuery?.toLowerCase() || '';

  document.getElementById('searchResultText').innerText = `Showing results for "${query}"`;

  const filtered = state.products.filter(p =>
    p.name.toLowerCase().includes(query) ||
    p.category.toLowerCase().includes(query) ||
    p.tags.some(tag => tag.toLowerCase().includes(query))
  );

  const container = document.getElementById('searchResults');

  if (filtered.length === 0) {
    container.innerHTML = `<p>No products found</p>`;
    return;
  }

  container.innerHTML = filtered.map(p => `
    <div class="product-card" onclick="navigate('product', { productId: '${p.id}' })">
      <img src="${p.image}" />
      <h3>${p.name}</h3>
      <p>₹${p.price}</p>
    </div>
  `).join('');
}