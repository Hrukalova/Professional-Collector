export const educationFields = [
  ['institution', 'Учебное заведение'], ['city', 'Город'], ['level', 'Уровень или степень'],
  ['period', 'Период'], ['description', 'Описание'],
];
export const workFields = [
  ['company', 'Компания', true], ['position', 'Должность', true], ['city', 'Город'],
  ['period', 'Период'], ['description', 'Описание'],
];

export function emptyProfile() {
  return {
    version: 1, firstName: '', lastName: '',
    contacts: { phone: '', email: '', city: '', links: [] },
    education: [], workExperience: [],
  };
}
