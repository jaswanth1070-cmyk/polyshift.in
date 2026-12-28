const authForm = document.querySelector('#auth-form');
const authError = document.querySelector('#auth-error');
const switchButton = document.querySelector('#auth-switch');
const switchPrompt = document.querySelector('#auth-switch-prompt');
const submitButton = document.querySelector('#auth-submit');
const footnote = document.querySelector('#auth-footnote');
const googleSignin = document.querySelector('#google-signin');
let selectedRole = 'user';
let registering = false;
let googleConfigured = false;

function updateAuthMode() {
  const isUser = selectedRole === 'user';
  const password = authForm.elements.password;
  document.querySelectorAll('.auth-role').forEach((button) => {
    const active = button.dataset.role === selectedRole;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  registering = isUser && registering;
  password.autocomplete = registering ? 'new-password' : 'current-password';
  password.setAttribute('aria-label', registering ? 'Create password' : 'Password');
  submitButton.textContent = registering ? 'Create account' : 'Sign in';
  switchButton.hidden = !isUser;
  switchPrompt.hidden = !isUser;
  switchButton.textContent = registering ? 'Sign in instead' : 'Create an account';
  googleSignin.hidden = !googleConfigured || registering;
  footnote.textContent = isUser
    ? 'Passwords must be at least 12 characters.'
    : 'For Google sign-in, use the verified account configured as the admin email.';
}

document.querySelectorAll('.auth-role').forEach((button) => {
  button.addEventListener('click', () => {
    selectedRole = button.dataset.role;
    if (selectedRole === 'admin') registering = false;
    authError.textContent = '';
    updateAuthMode();
  });
});

switchButton.addEventListener('click', () => {
  registering = !registering;
  authError.textContent = '';
  updateAuthMode();
});

document.querySelector('#google-button').addEventListener('click', () => {
  window.location.assign('/api/auth/google');
});

authForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  authError.textContent = '';
  submitButton.disabled = true;
  const credentials = {
    email: authForm.elements.email.value.trim(),
    password: authForm.elements.password.value
  };
  try {
    const endpoint = registering ? '/api/auth/register' : '/api/auth/login';
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...credentials, role: selectedRole })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Sign in could not be completed.');
    window.location.replace('/index.html');
  } catch (error) {
    authError.textContent = error.message || 'The server could not be reached. Please try again.';
  } finally {
    submitButton.disabled = false;
  }
});

const googleError = new URLSearchParams(window.location.search).get('google');
if (googleError === 'failed') {
  authError.textContent = 'Google sign-in could not be completed. Please try again.';
} else if (googleError === 'not-configured') {
  authError.textContent = 'Google sign-in has not been configured for this website yet.';
}

fetch('/api/auth/google/status')
  .then((response) => response.json())
  .then((result) => {
    googleConfigured = result.configured === true;
    updateAuthMode();
  })
  .catch(() => updateAuthMode());

updateAuthMode();
