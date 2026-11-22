const activitySkills = [
  ['Вёрстка веб-страниц', /(?:сверст[а-яё]*|вёрстк[а-яё]*|верстк[а-яё]*)/iu],
  ['Прототипирование', /(?:собрал[аи]?|разработал[аи]?|подготовил[аи]?|создал[аи]?)\s+[^.!?]{0,45}прототип/iu],
  ['Интервью с пользователями', /(?:пров[её]л[аи]?|организовал[аи]?)\s+[^.!?]{0,40}интервью/iu],
  ['Анализ данных', /(?:анализ[а-яё]*|проанализировал[аи]?)\s+[^.!?]{0,30}данн/iu],
  ['Автоматизация отчётности', /автоматизировал[аи]?\s+[^.!?]{0,50}отч[её]т/iu],
  ['Тестирование', /(?:протестировал[аи]?|написал[аи]?\s+(?:авто)?тесты)/iu],
];

export function fallbackSkills(cases, existing = []) {
  const inferred = [...existing];
  const usedNames = new Set(inferred.map(skill => skill.name.toLowerCase()));
  for (const item of cases) {
    for (const fact of item.facts) {
      for (const [name, pattern] of activitySkills) {
        if (inferred.length >= 5) return inferred;
        const match = pattern.exec(fact.text);
        if (usedNames.has(name.toLowerCase()) || !match || /(?:^|\s)не\s*$/iu.test(fact.text.slice(0, match.index))) continue;
        inferred.push({
          name, level: 'базовый', source: 'fallback',
          evidence: [{ caseId: item.id, factId: fact.id, title: item.title, text: fact.text }],
        });
        usedNames.add(name.toLowerCase());
      }
    }
  }
  return inferred;
}
