import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { vacancyTitle } from '@/lib/resume-history';

const dateLabel = new Intl.DateTimeFormat('ru', { dateStyle: 'long', timeStyle: 'short' });

export default function ResumeHistory({ entries, onStart }) {
  const [openedId, setOpenedId] = useState(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const opened = entries.find(entry => entry.id === openedId);

  async function redownload() {
    setDownloading(true);
    setDownloadError('');
    try {
      const { createResumeDocx, downloadResumeDocx } = await import('@/lib/resume-docx');
      const blob = await createResumeDocx(opened.generatedText);
      downloadResumeDocx(blob, opened.docxName);
    } catch {
      setDownloadError('Не удалось скачать документ. Попробуйте ещё раз.');
    } finally {
      setDownloading(false);
    }
  }

  return <>
    <header><div><h1>Мои резюме</h1><p>История резюме в вашем аккаунте.</p></div></header>
    {!entries.length && <section className="panel resume-history">
      <p>После первого скачивания резюме появится здесь.</p>
      <Button variant="outline" onClick={onStart}>Создание резюме</Button>
    </section>}
    {!!entries.length && <div className="resume-layout">
      <section className="panel resume-history" aria-label="Сохранённые резюме">
        {entries.map(entry => <button className="resume-case-option resume-history-entry" type="button" key={entry.id}
          aria-pressed={entry.id === openedId} onClick={() => { setOpenedId(entry.id); setDownloadError(''); }}>
          <strong>{vacancyTitle(entry.vacancyText)}</strong>
          <span className="resume-case-role">{dateLabel.format(new Date(entry.date))}</span>
        </button>)}
      </section>
      {opened && <section className="panel resume-history" aria-label="Выбранное резюме">
        <h2>{vacancyTitle(opened.vacancyText)}</h2>
        <p className="resume-case-role">{opened.docxName}</p>
        <details><summary>Текст вакансии</summary><p className="resume-history-vacancy">{opened.vacancyText}</p></details>
        <Button variant="outline" className="primary" type="button" disabled={downloading} onClick={() => void redownload()}>
          {downloading ? 'Готовим документ…' : 'Скачать снова'}
        </Button>
        {downloadError && <p role="alert">{downloadError}</p>}
      </section>}
    </div>}
  </>;
}
