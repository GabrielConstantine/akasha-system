'use strict';
const tabButtons = { register: document.getElementById('tab-register'), login: document.getElementById('tab-login') };
const forms = { register: document.getElementById('form-register'), login: document.getElementById('form-login') };
const classSelect = document.getElementById('class-name');
let skillNamesByClass = {};

function showTab(tabName) {
  for (const name of Object.keys(tabButtons)) {
    tabButtons[name].setAttribute('aria-selected', String(name === tabName));
    forms[name].hidden = name !== tabName;
  }
}
tabButtons.register.addEventListener('click', () => showTab('register'));
tabButtons.login.addEventListener('click', () => showTab('login'));

(async () => {
  try {
    skillNamesByClass = await Akasha.api('/api/classes');
    classSelect.innerHTML = '<option value="">Escolha sua classe</option>' +
      Object.keys(skillNamesByClass).map((className) => `<option>${className}</option>`).join('');
  } catch {
    classSelect.innerHTML = '<option value="">Não foi possível carregar as classes</option>';
  }
})();

classSelect.addEventListener('change', () => {
  const skillNames = skillNamesByClass[classSelect.value];
  document.getElementById('class-hint').textContent = skillNames
    ? `Habilidades: ${skillNames.join(', ')}.` : 'Ela define as habilidades usadas no RPG.';
});

// Envia o formulário e mostra os erros de validação ao lado de cada campo (data-error="campo").
function bindFormSubmit(form, url, noticeId) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const notice = document.getElementById(noticeId);
    const submitButton = form.querySelector('button[type=submit]');
    notice.hidden = true;
    form.querySelectorAll('[data-error]').forEach((span) => { span.textContent = ''; });
    submitButton.disabled = true;

    try {
      await Akasha.api(url, { method: 'POST', body: Object.fromEntries(new FormData(form).entries()) });
      location.href = '/hub';
    } catch (error) {
      const fieldErrors = error.data && error.data.errors;
      if (fieldErrors) {
        for (const [field, message] of Object.entries(fieldErrors)) {
          const target = form.querySelector(`[data-error="${field}"]`);
          if (target) target.textContent = message;
        }
        notice.textContent = 'Revise os campos destacados.';
      } else {
        notice.textContent = error.message;
      }
      notice.hidden = false;
      submitButton.disabled = false;
    }
  });
}
bindFormSubmit(forms.register, '/api/register', 'notice-register');
bindFormSubmit(forms.login, '/api/login', 'notice-login');
