import React from 'react';

export default function FormErrors({ errors }) {
  const entries = Object.entries(errors);
  if (entries.length < 2) return null;
  return <div className="warning" id="form-errors" tabIndex={-1} role="alert">
    <strong>Проверьте поля</strong>
    <ul className="form-error-list">
      {entries.map(([id, message]) => <li key={id}>
        <a href={`#${id}`} onClick={event => {
          event.preventDefault();
          document.getElementById(id)?.focus();
        }}>{message}</a>
      </li>)}
    </ul>
  </div>;
}
