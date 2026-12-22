import { emailPlaceholder } from './email-placeholder';

describe('emailPlaceholder', () => {
  it('takes the domain of the signed-in person’s own address', () => {
    expect(emailPlaceholder('name', 'records.head@futo.edu.ng')).toBe('name@futo.edu.ng');
    expect(emailPlaceholder('name', 'Records.Head@UNN.edu.ng ')).toBe('name@unn.edu.ng');
  });

  it('shows a neutral example when nobody is known, or the address is not one', () => {
    expect(emailPlaceholder('you')).toBe('you@university.edu.ng');
    expect(emailPlaceholder('name', null)).toBe('name@university.edu.ng');
    expect(emailPlaceholder('name', 'not an email')).toBe('name@university.edu.ng');
  });
});
