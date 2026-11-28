import { supabase } from "@/integrations/supabase/client";
import { getAuthUser } from "@/lib/authUser";

export interface Supplier {
  id: string;
  name: string;
  phone: string;
  email: string;
  category: string;
  services: string;
  priceRange: string;
  rating: number;
  isFavorite: boolean;
  isActive: boolean;
  address: string;
  instagram: string;
  website: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export type SupplierInput = Omit<Supplier, "id" | "createdAt" | "updatedAt">;

const map = (r: any): Supplier => ({
  id: r.id,
  name: r.name,
  phone: r.phone ?? "",
  email: r.email ?? "",
  category: r.category ?? "",
  services: r.services ?? "",
  priceRange: r.price_range ?? "",
  rating: r.rating ?? 0,
  isFavorite: !!r.is_favorite,
  isActive: r.is_active !== false,
  address: r.address ?? "",
  instagram: r.instagram ?? "",
  website: r.website ?? "",
  notes: r.notes ?? "",
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const toRow = (s: SupplierInput) => ({
  name: s.name,
  phone: s.phone,
  email: s.email,
  category: s.category,
  services: s.services,
  price_range: s.priceRange,
  rating: s.rating,
  is_favorite: s.isFavorite,
  is_active: s.isActive,
  address: s.address,
  instagram: s.instagram,
  website: s.website,
  notes: s.notes,
});

export const SUPPLIER_CATEGORIES = [
  "Buffet",
  "Decoração",
  "Som & Iluminação",
  "DJ / Música",
  "Fotografia",
  "Filmagem",
  "Bolo & Doces",
  "Bebidas",
  "Cerimonial",
  "Segurança",
  "Limpeza",
  "Mobiliário",
  "Flores",
  "Convites",
  "Transporte",
  "Outros",
];

export async function getSuppliers(): Promise<Supplier[]> {
  const { data, error } = await supabase
    .from("suppliers")
    .select("*")
    .order("is_favorite", { ascending: false })
    .order("name", { ascending: true });
  if (error) throw error;
  return (data || []).map(map);
}

export async function addSupplier(input: SupplierInput): Promise<Supplier> {
  const { data: { user } } = await getAuthUser();
  if (!user) throw new Error("Não autenticado");
  const { data, error } = await supabase
    .from("suppliers")
    .insert({ ...toRow(input), user_id: user.id })
    .select()
    .single();
  if (error) throw error;
  return map(data);
}

export async function updateSupplier(id: string, input: SupplierInput): Promise<Supplier> {
  const { data, error } = await supabase
    .from("suppliers")
    .update(toRow(input))
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return map(data);
}

export async function deleteSupplier(id: string): Promise<void> {
  const { error } = await supabase.from("suppliers").delete().eq("id", id);
  if (error) throw error;
}

export async function toggleSupplierFavorite(id: string, value: boolean): Promise<void> {
  const { error } = await supabase
    .from("suppliers")
    .update({ is_favorite: value })
    .eq("id", id);
  if (error) throw error;
}
