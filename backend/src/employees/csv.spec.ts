import { parseCsv } from './csv';

describe('parseCsv', () => {
  it('reads semicolon files with accents and a BOM', () => {
    expect(parseCsv('\uFEFFcuil;nombre;apellido\r\n20123456786;José;Muñoz\r\n')).toEqual([
      ['cuil', 'nombre', 'apellido'],
      ['20123456786', 'José', 'Muñoz'],
    ]);
  });

  it('reads comma files', () => {
    expect(parseCsv('cuil,nombre\n1,Ana\n2,Beto')).toEqual([['cuil', 'nombre'], ['1', 'Ana'], ['2', 'Beto']]);
  });

  it('keeps separators and doubled quotes inside quoted fields', () => {
    expect(parseCsv('a,b\n"x, y","say ""hi"""\n')).toEqual([['a', 'b'], ['x, y', 'say "hi"']]);
  });

  it('skips blank lines and keeps empty cells', () => {
    expect(parseCsv('a;b;c\n\n1;;3\n\n')).toEqual([['a', 'b', 'c'], ['1', '', '3']]);
  });
});
