// Imagen de portada o foto de perfil; si no hay, un marcador con la inicial (sin llamadas de red).
export default function Portada({ id, nombre, className = "" }: { id?: string | null; nombre: string; className?: string }) {
  if (id) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={`/api/imagenes/${id}`} alt={`Imagen de ${nombre}`} loading="lazy" className={`object-cover ${className}`} />;
  }
  return (
    <div aria-hidden="true" className={`flex items-center justify-center bg-gradient-to-br from-emerald-100 to-emerald-300 text-4xl font-bold text-emerald-900 ${className}`}>
      {nombre.trim().charAt(0).toUpperCase() || "R"}
    </div>
  );
}
