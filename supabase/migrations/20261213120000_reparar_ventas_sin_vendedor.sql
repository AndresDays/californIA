-- Ventas guardadas sin vendedor ni sucursal.
--
-- En la versión 2.57.1 el registro de pacientes pedía empleados.id_sucursal,
-- una columna que no existe (la tabla guarda la sucursal como texto). La
-- consulta del empleado fallaba y la venta se guardaba con id_empleado nulo y
-- sin sucursal, así que no aparecía en el reporte de quien la registró.
--
-- Quién creó cada solicitud quedó en solicitudes_auditoria (evento
-- solicitud_creada, con la cuenta de acceso de quien la registró): de ahí se
-- recuperan el vendedor y su sucursal. Sólo se tocan ventas sin vendedor, y la
-- sucursal sólo donde falta. Es seguro correrla más de una vez.

with creadores as (
	select distinct on (a.id_venta)
		a.id_venta,
		e.id_empleado,
		e.sucursal
	from public.solicitudes_auditoria a
	join public.empleados e on e.auth_uuid = a.actor_auth_uuid
	where a.evento = 'solicitud_creada'
		and a.id_venta is not null
	order by a.id_venta, a.created_at
),
con_sucursal as (
	select
		c.id_venta,
		c.id_empleado,
		s.id_sucursal,
		coalesce(s.nombre, c.sucursal) as sucursal
	from creadores c
	left join public.sucursales s
		on translate(upper(trim(s.nombre)), 'ÁÉÍÓÚÜÑ', 'AEIOUUN')
			= translate(upper(trim(c.sucursal)), 'ÁÉÍÓÚÜÑ', 'AEIOUUN')
)
update public.ventas v
set
	id_empleado = cs.id_empleado,
	id_sucursal = coalesce(v.id_sucursal, cs.id_sucursal),
	sucursal = coalesce(nullif(v.sucursal, ''), cs.sucursal)
from con_sucursal cs
where v.id_venta = cs.id_venta
	and v.id_empleado is null;

-- Sus pagos se registraron también sin sucursal: toman la de su venta, para
-- que cuadren en el cierre de caja de esa sucursal.
update public.movimientos_pago_venta m
set id_sucursal = v.id_sucursal
from public.ventas v
where m.id_venta = v.id_venta
	and m.id_sucursal is null
	and v.id_sucursal is not null;

-- Y sus estudios, que también guardan la sucursal de la venta.
update public.estudios_venta ev
set
	id_sucursal = v.id_sucursal,
	sucursal = coalesce(nullif(ev.sucursal, ''), v.sucursal)
from public.ventas v
where ev.id_venta = v.id_venta
	and ev.id_sucursal is null
	and v.id_sucursal is not null;
