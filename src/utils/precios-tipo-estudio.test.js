import { filtrarPreciosCatalogo, tipoEstudioDePrecio } from './precios-tipo-estudio';

const catalogos = {
	imagen: new Map([
		['RM-CRANEO-SIMPLE', 'resonancia'],
		['TAC-ABDOMEN', 'tomografia'],
		['OT-MASTOGRAFIA-BILATERAL', 'otro'],
		['OT-DENSITOMETRIA-COLUMNA', 'otro'],
		['US-RENAL', 'ultrasonido'],
	]),
	laboratorio: new Set(['BH', 'QS6']),
	paquetes: new Set(['PTIR']),
};

describe('tipoEstudioDePrecio', () => {
	test('el catálogo de imagen dice la modalidad', () => {
		expect(tipoEstudioDePrecio({ clave: 'RM-CRANEO-SIMPLE', descripcion: 'RM CRANEO SIMPLE' }, catalogos)).toBe('Resonancia');
		expect(tipoEstudioDePrecio({ clave: 'tac-abdomen' }, catalogos)).toBe('Tomografía');
		expect(tipoEstudioDePrecio({ clave: 'US-RENAL', descripcion: 'U.S. RENAL' }, catalogos)).toBe('Ultrasonido');
	});

	test('mastografía y densitometría se reconocen por su nombre aunque el catálogo diga "otro"', () => {
		expect(tipoEstudioDePrecio({ clave: 'OT-MASTOGRAFIA-BILATERAL', descripcion: 'MASTOGRAFIA BILATERAL' }, catalogos)).toBe('Mastografía');
		expect(tipoEstudioDePrecio({ clave: 'OT-DENSITOMETRIA-COLUMNA', descripcion: 'DENSITOMETRÍA DE COLUMNA' }, catalogos)).toBe('Densitometría');
	});

	test('laboratorio y paquetes', () => {
		expect(tipoEstudioDePrecio({ clave: 'BH', descripcion: 'BIOMETRIA HEMATICA' }, catalogos)).toBe('Laboratorio');
		expect(tipoEstudioDePrecio({ clave: 'PTIR', tipo: 'Estudio' }, catalogos)).toBe('Paquete');
		expect(tipoEstudioDePrecio({ clave: 'X1', tipo: 'Paquete' }, catalogos)).toBe('Paquete');
	});

	test('fuera de los catálogos, por el prefijo de la clave o la descripción', () => {
		expect(tipoEstudioDePrecio({ clave: 'RX-TORAX' }, catalogos)).toBe('Rayos X');
		expect(tipoEstudioDePrecio({ clave: '', descripcion: 'U.S. DE HIGADO' }, catalogos)).toBe('Ultrasonido');
		expect(tipoEstudioDePrecio({ clave: 'ZZZ', descripcion: 'ALGO RARO' }, catalogos)).toBe('Otros');
	});
});

test('filtrarPreciosCatalogo filtra por convenio, tipo y búsqueda, y ordena', () => {
	const precios = [
		{ id: 1, cliente: 'Particular', tipoEstudio: 'Laboratorio', clave: 'BH', descripcion: 'BIOMETRIA HEMATICA' },
		{ id: 2, cliente: 'IMSS', tipoEstudio: 'Resonancia', clave: 'RM-CRANEO-SIMPLE', descripcion: 'RM CRANEO SIMPLE' },
		{ id: 3, cliente: 'IMSS', tipoEstudio: 'Laboratorio', clave: 'QS6', descripcion: 'QUÍMICA SANGUÍNEA 6' },
		{ id: 4, cliente: 'Particular', tipoEstudio: 'Resonancia', clave: 'RM-CRANEO-SIMPLE', descripcion: 'RM CRANEO SIMPLE' },
	];

	expect(filtrarPreciosCatalogo(precios, { convenio: 'IMSS' }).map((p) => p.id)).toEqual([3, 2]);
	expect(filtrarPreciosCatalogo(precios, { tipoEstudio: 'Resonancia' }).map((p) => p.id)).toEqual([2, 4]);
	expect(filtrarPreciosCatalogo(precios, { busqueda: 'quimica' }).map((p) => p.id)).toEqual([3]);
	expect(filtrarPreciosCatalogo(precios, {}).map((p) => p.id)).toEqual([3, 2, 1, 4]);
});
