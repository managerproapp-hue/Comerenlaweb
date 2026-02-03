import React, { useState, useEffect, useMemo } from 'react';
import { Recipe, AppSettings, Product, MenuPlan, MenuRecipeItem, ChecklistItem, ShoppingListItem, ALLERGEN_ICONS, Ingredient, DEFAULT_PRODUCT_FAMILIES } from '../types';
import {
  ArrowLeft, Plus, Trash2, Calendar, Users, Save,
  ChefHat, Search, BookOpen, Clock, FileText, Download, Check, ShoppingCart, X, Printer, Edit3, ClipboardList, AlertCircle, CheckCircle2, LayoutGrid, RotateCcw
} from 'lucide-react';
import { parseQuantity, normalizeToBasics, formatNormalized } from '../utils';

interface MenuPlannerProps {
  recipes: Recipe[];
  settings: AppSettings;
  onBack: () => void;
  productDatabase: Product[];
  savedMenus: MenuPlan[];
  onSaveMenu: (menu: MenuPlan) => void;
  onDeleteMenu: (id: string) => void;
}

export const MenuPlanner: React.FC<MenuPlannerProps> = ({
  recipes, settings, onBack, productDatabase, savedMenus, onSaveMenu, onDeleteMenu
}) => {
  const [isCreating, setIsCreating] = useState(false);
  const [editingMenuId, setEditingMenuId] = useState<string | null>(null);

  // UI States
  const [isAddRecipeOpen, setIsAddRecipeOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [showShoppingList, setShowShoppingList] = useState(false);
  const [verifyingRecipe, setVerifyingRecipe] = useState<MenuRecipeItem | null>(null);
  // Temporary state for editing ingredients in modal
  const [tempIngredients, setTempIngredients] = useState<Ingredient[]>([]);

  // Form State
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [pax, setPax] = useState(1);
  const [menuItems, setMenuItems] = useState<MenuRecipeItem[]>([]);
  const [customShoppingList, setCustomShoppingList] = useState<ShoppingListItem[] | undefined>(undefined);

  const filteredRecipes = recipes.filter(r =>
    r.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  // Get unique families from products + default
  const availableFamilies = useMemo(() => {
    const fams = new Set([...(settings.productFamilies || DEFAULT_PRODUCT_FAMILIES)]);
    productDatabase.forEach(p => {
      if (p.category) fams.add(p.category);
    });
    return Array.from(fams).sort();
  }, [productDatabase, settings]);

  const handleStartNew = () => {
    setTitle('');
    setDate(new Date().toISOString().split('T')[0]);
    setPax(1);
    setMenuItems([]);
    setCustomShoppingList(undefined);
    setEditingMenuId(null);
    setIsCreating(true);
  };

  const handleEdit = (menu: MenuPlan) => {
    setEditingMenuId(menu.id);
    setTitle(menu.title);
    setDate(menu.date);
    setPax(menu.pax);
    // Migration logic
    if (menu.items && menu.items.length > 0) {
      setMenuItems(menu.items);
    } else if (menu.recipeIds) {
      setMenuItems(menu.recipeIds.map(rid => ({
        recipeId: rid,
        customPax: menu.pax,
        checklist: generateDefaultChecklist(recipes.find(r => r.id === rid))
      })));
    } else {
      setMenuItems([]);
    }
    setCustomShoppingList(menu.customShoppingList);
    setIsCreating(true);
  };

  const generateDefaultChecklist = (recipe?: Recipe): ChecklistItem[] => {
    if (!recipe) return [];
    const items: ChecklistItem[] = [];
    recipe.subRecipes.forEach((sub, idx) => {
      items.push({
        id: `def-${idx}-${Date.now()}`,
        text: sub.name,
        isChecked: false
      });
    });
    // Add default tasks
    items.push({ id: `temp-${Date.now()}`, text: "Verificar temperatura servicio", isChecked: false });
    return items;
  };

  const handleSave = () => {
    if (!title.trim() || menuItems.length === 0) {
      alert('Por favor, indica un título y selecciona al menos una receta.');
      return;
    }

    const menu: MenuPlan = {
      id: editingMenuId || Date.now().toString(),
      title,
      date,
      pax,
      items: menuItems,
      customShoppingList,
      lastModified: Date.now()
    };

    onSaveMenu(menu);
    setIsCreating(false);
  };

  const addRecipeToMenu = (recipeId: string) => {
    const exists = menuItems.find(item => item.recipeId === recipeId);
    if (exists) return; // Already added

    const recipe = recipes.find(r => r.id === recipeId);
    setMenuItems(prev => [...prev, {
      recipeId,
      customPax: pax, // Default to menu pax
      checklist: generateDefaultChecklist(recipe),
      isVerified: false
    }]);
    setIsAddRecipeOpen(false); // Close modal after adding
    setSearchTerm(''); // Reset search
  };

  const removeRecipeFromMenu = (recipeId: string) => {
    setMenuItems(prev => prev.filter(item => item.recipeId !== recipeId));
  };

  // --- Verification Modal Logic ---
  const openVerification = (item: MenuRecipeItem) => {
    setVerifyingRecipe({ ...item }); // Clone for editing

    // Initialize ingredients for editing
    if (item.customIngredients && item.customIngredients.length > 0) {
      setTempIngredients([...item.customIngredients]);
    } else {
      const recipe = recipes.find(r => r.id === item.recipeId);
      if (recipe) {
        setTempIngredients(getRecipeIngredientsForPax(recipe, item.customPax));
      } else {
        setTempIngredients([]);
      }
    }
  };

  // Recalculate temp ingredients when pax changes in modal (only if NOT verified yet or if user wants to reset)
  useEffect(() => {
    if (verifyingRecipe && !verifyingRecipe.customIngredients) {
      const recipe = recipes.find(r => r.id === verifyingRecipe.recipeId);
      if (recipe) {
        setTempIngredients(getRecipeIngredientsForPax(recipe, verifyingRecipe.customPax));
      }
    }
  }, [verifyingRecipe?.customPax]);

  const saveVerification = () => {
    if (!verifyingRecipe) return;
    setMenuItems(prev => prev.map(item =>
      item.recipeId === verifyingRecipe.recipeId ? {
        ...verifyingRecipe,
        customIngredients: tempIngredients, // Save the edited ingredients
        isVerified: true
      } : item
    ));
    setVerifyingRecipe(null);
  };

  const updateChecklistItem = (id: string, updates: Partial<ChecklistItem>) => {
    if (!verifyingRecipe) return;
    setVerifyingRecipe({
      ...verifyingRecipe,
      checklist: verifyingRecipe.checklist.map(item =>
        item.id === id ? { ...item, ...updates } : item
      )
    });
  };

  const addChecklistItem = () => {
    if (!verifyingRecipe) return;
    const newItem: ChecklistItem = {
      id: `custom-${Date.now()}`,
      text: "Nueva tarea...",
      isChecked: false,
      isCustom: true
    };
    setVerifyingRecipe({
      ...verifyingRecipe,
      checklist: [...verifyingRecipe.checklist, newItem]
    });
  };

  const removeChecklistItem = (id: string) => {
    if (!verifyingRecipe) return;
    setVerifyingRecipe({
      ...verifyingRecipe,
      checklist: verifyingRecipe.checklist.filter(item => item.id !== id)
    });
  };

  // Ingredient Editing in Verification
  const updateTempIngredient = (index: number, field: keyof Ingredient, value: string | number) => {
    const newIngs = [...tempIngredients];
    newIngs[index] = { ...newIngs[index], [field]: value };
    setTempIngredients(newIngs);
  };

  const addTempIngredient = () => {
    setTempIngredients([...tempIngredients, {
      id: `new-${Date.now()}`,
      name: "Nuevo ingrediente",
      quantity: "1",
      unit: "ud",
      allergens: []
    }]);
  };

  const removeTempIngredient = (index: number) => {
    const newIngs = [...tempIngredients];
    newIngs.splice(index, 1);
    setTempIngredients(newIngs);
  };

  // Helper to generate scaled ingredients from recipe
  const getRecipeIngredientsForPax = (recipe: Recipe, customPax: number): Ingredient[] => {
    const ratio = customPax / recipe.yieldQuantity;
    return recipe.subRecipes.flatMap(sub => sub.ingredients.map(ing => ({
      ...ing,
      // Store scaled quantity as string in the temp ingredient for editing
      quantity: (parseQuantity(ing.quantity) * ratio).toString()
    })));
  };

  // --- Shopping List Logic ---

  const calculatedShoppingList = useMemo(() => {
    if (customShoppingList) return customShoppingList; // Return verified list if exists

    const list: Record<string, ShoppingListItem> = {};

    menuItems.forEach(menuItem => {
      const recipe = recipes.find(r => r.id === menuItem.recipeId);
      if (!recipe) return;

      // Use custom ingredients if available (already scaled), otherwise calculate
      if (menuItem.customIngredients) {
        menuItem.customIngredients.forEach(ing => {
          const qty = parseQuantity(ing.quantity); // Already scaled in customIngredients
          const normalized = normalizeToBasics(qty, ing.unit);
          const key = ing.name.toUpperCase();

          let family = "OTROS / SIN CLASIFICAR";
          const product = productDatabase.find(p => p.name.toUpperCase() === key);
          if (product?.category) family = product.category;
          else if (ing.category) family = ing.category;

          if (!list[key]) {
            list[key] = {
              id: key,
              name: ing.name,
              quantity: normalized.value,
              unit: normalized.base,
              family,
              isManual: false
            };
          } else {
            list[key].quantity += normalized.value;
          }
        });
      } else {
        // Fallback to original recipe scaling
        const ratio = menuItem.customPax / recipe.yieldQuantity;
        recipe.subRecipes?.forEach(sub => {
          sub.ingredients?.forEach(ing => {
            const qty = parseQuantity(ing.quantity) * ratio;
            const normalized = normalizeToBasics(qty, ing.unit);
            const key = ing.name.toUpperCase();

            let family = "OTROS / SIN CLASIFICAR";
            const product = productDatabase.find(p => p.name.toUpperCase() === key);
            if (product?.category) family = product.category;
            else if (ing.category) family = ing.category;

            if (!list[key]) {
              list[key] = {
                id: key,
                name: ing.name,
                quantity: normalized.value,
                unit: normalized.base,
                family,
                isManual: false
              };
            } else {
              list[key].quantity += normalized.value;
            }
          });
        });
      }
    });

    return Object.values(list).sort((a, b) => a.family.localeCompare(b.family) || a.name.localeCompare(b.name));
  }, [menuItems, recipes, customShoppingList, productDatabase]);

  const toggleShoppingItemCheck = (id: string) => {
    if (!customShoppingList) {
      setCustomShoppingList(calculatedShoppingList.map(item =>
        item.id === id ? { ...item, isChecked: !item.isChecked } : item
      ));
    } else {
      setCustomShoppingList(customShoppingList.map(item =>
        item.id === id ? { ...item, isChecked: !item.isChecked } : item
      ));
    }
  };

  const updateShoppingItem = (id: string, updates: Partial<ShoppingListItem>) => {
    const listToUse = customShoppingList || calculatedShoppingList;
    const newList = listToUse.map(item => item.id === id ? { ...item, ...updates } : item);
    setCustomShoppingList(newList);
  };

  const addShoppingItem = () => {
    const newItem: ShoppingListItem = {
      id: `manual-${Date.now()}`,
      name: "Nuevo Producto",
      quantity: 1,
      unit: "ud",
      family: "VARIOS",
      isManual: true
    };
    setCustomShoppingList([...(customShoppingList || calculatedShoppingList), newItem]);
  };

  const groupedShoppingList = useMemo(() => {
    const groups: Record<string, ShoppingListItem[]> = {};
    const list = customShoppingList || calculatedShoppingList;

    list.forEach(item => {
      const fam = item.family || 'OTROS';
      if (!groups[fam]) groups[fam] = [];
      groups[fam].push(item);
    });

    return groups;
  }, [calculatedShoppingList, customShoppingList]);


  return (
    <div className="min-h-screen bg-slate-50 pb-20 font-sans print:bg-white print:pb-0">
      <div className="bg-white border-b border-slate-200 px-8 py-4 sticky top-0 z-40 shadow-sm flex justify-between items-center print:hidden">
        <div className="flex items-center gap-4">
          <button onClick={onBack} className="p-2 hover:bg-slate-100 rounded-full transition-colors">
            <ArrowLeft size={24} className="text-slate-600" />
          </button>
          <div className="flex flex-col">
            <h2 className="text-xl font-black text-slate-800 uppercase tracking-tighter flex items-center gap-2">
              <Calendar className="text-indigo-500" /> Planificador de Menús
            </h2>
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Gestión de servicios y planificación</p>
          </div>
        </div>
        {!isCreating && (
          <button
            onClick={handleStartNew}
            className="px-6 py-3 bg-slate-900 text-white rounded-2xl hover:bg-slate-800 flex items-center gap-2 shadow-xl font-black uppercase text-xs tracking-widest transition-all"
          >
            <Plus size={18} /> Nuevo Menú
          </button>
        )}
      </div>

      <div className="max-w-7xl mx-auto p-8 print:p-0 print:max-w-none">
        {isCreating ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 print:block">
            {/* Formulario y Lista de Recetas (FULL WIDTH NOW) */}
            <div className="lg:col-span-12 space-y-6 print:hidden">
              <div className="bg-white rounded-[2.5rem] shadow-sm border border-slate-200 p-8 space-y-6">
                <div className="flex justify-between items-start">
                  <div className="w-full">
                    <label className="block text-[10px] font-black text-slate-500 uppercase mb-2 tracking-widest">Título del Menú / Evento</label>
                    <input
                      type="text"
                      value={title}
                      onChange={e => setTitle(e.target.value)}
                      className="w-full px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl outline-none text-lg font-black uppercase focus:ring-2 focus:ring-indigo-100 transition-all"
                      placeholder="EJ: SERVICIO DE COMIDA..."
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
                  <div className="md:col-span-1">
                    <label className="block text-[10px] font-black text-slate-500 uppercase mb-2 tracking-widest">Fecha</label>
                    <input
                      type="date"
                      value={date}
                      onChange={e => setDate(e.target.value)}
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-100 rounded-xl font-bold outline-none"
                    />
                  </div>
                  <div className="md:col-span-1">
                    <label className="block text-[10px] font-black text-slate-500 uppercase mb-2 tracking-widest">PAX Global</label>
                    <input
                      type="number"
                      value={pax}
                      onChange={e => {
                        const val = Number(e.target.value);
                        setPax(val);
                        setMenuItems(prev => prev.map(i => ({ ...i, customPax: val })));
                      }}
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-100 rounded-xl font-black outline-none"
                    />
                  </div>
                  <div className="md:col-span-2 flex items-end gap-3">
                    <button
                      onClick={() => setIsCreating(false)}
                      className="flex-1 py-3 bg-slate-100 text-slate-600 rounded-xl font-black uppercase text-[10px] tracking-widest hover:bg-slate-200 transition-colors"
                    >
                      Cancelar
                    </button>
                    <button
                      onClick={handleSave}
                      className="flex-1 py-3 bg-indigo-600 text-white rounded-xl font-black uppercase text-[10px] tracking-widest hover:bg-indigo-700 shadow-xl shadow-indigo-500/20 transition-all"
                    >
                      Guardar Plan
                    </button>
                  </div>
                </div>
              </div>

              <div className="bg-slate-900 rounded-[2rem] p-8 text-white min-h-[500px] flex flex-col relative overflow-hidden">
                <ChefHat className="absolute -right-10 -top-10 text-white/5 w-96 h-96" />

                <div className="flex justify-between items-center mb-8 relative z-10">
                  <div className="flex items-center gap-3">
                    <div className="p-3 bg-indigo-500 rounded-xl shadow-lg shadow-indigo-500/30 text-white">
                      <LayoutGrid size={24} />
                    </div>
                    <div>
                      <h4 className="text-xl font-black uppercase tracking-tight">Composición del Menú</h4>
                      <p className="text-white/60 text-[10px] font-bold uppercase tracking-widest">Total: {menuItems.length} platos</p>
                    </div>
                  </div>
                  <div className="flex gap-3">
                    <button onClick={() => setShowShoppingList(true)} className="bg-emerald-500 hover:bg-emerald-400 text-white px-5 py-3 rounded-xl shadow-lg transition-all font-black uppercase text-[10px] tracking-widest flex items-center gap-2">
                      <ShoppingCart size={16} /> Ver Pedido
                    </button>
                    <button onClick={() => setIsAddRecipeOpen(true)} className="bg-white text-slate-900 hover:bg-slate-100 px-5 py-3 rounded-xl shadow-lg transition-all font-black uppercase text-[10px] tracking-widest flex items-center gap-2">
                      <Plus size={16} /> Añadir Platos
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 relative z-10">
                  {menuItems.map((item, sIdx) => {
                    const r = recipes.find(x => x.id === item.recipeId);
                    return r ? (
                      <div key={item.recipeId} className={`relative p-5 rounded-2xl border transition-all group ${item.isVerified ? 'bg-emerald-500/10 border-emerald-500/50' : 'bg-white/5 border-white/10 hover:bg-white/10'}`}>
                        {item.isVerified && (
                          <div className="absolute top-3 right-3 text-emerald-400">
                            <CheckCircle2 size={20} className="fill-emerald-500/20" />
                          </div>
                        )}
                        <div className="mb-4">
                          <span className="text-indigo-400 font-black text-xs block mb-1">PLATO {sIdx + 1}</span>
                          <h4 className="text-sm font-black uppercase text-white leading-tight">{r.name}</h4>
                          <span className="text-[10px] text-white/40 uppercase tracking-widest font-bold">{r.category?.[0]}</span>
                        </div>

                        <div className="flex justify-between items-end border-t border-white/10 pt-4 mt-2">
                          <div className="flex flex-col">
                            <span className="text-[10px] text-white/50 uppercase tracking-widest font-bold">PAX Configurado</span>
                            <span className="text-xl font-black text-white">{item.customPax}</span>
                          </div>

                          <div className="flex gap-2">
                            <button onClick={() => openVerification(item)} className={`px-3 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-colors flex items-center gap-1 ${item.isVerified ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/20' : 'bg-white text-slate-900 hover:bg-indigo-50'}`}>
                              {item.isVerified ? <Check size={12} /> : <Edit3 size={12} />} {item.isVerified ? 'Revisado' : 'Revisar'}
                            </button>
                            <button onClick={() => removeRecipeFromMenu(item.recipeId)} className="p-2 bg-rose-500/20 text-rose-400 hover:bg-rose-500 hover:text-white rounded-lg transition-colors">
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : null;
                  })}
                  {menuItems.length === 0 && (
                    <div className="col-span-full border-2 border-dashed border-white/10 rounded-3xl p-12 flex flex-col items-center justify-center text-center">
                      <div className="w-16 h-16 bg-white/5 rounded-full flex items-center justify-center text-white/20 mb-4">
                        <LayoutGrid size={32} />
                      </div>
                      <p className="text-white/40 font-black uppercase tracking-widest text-sm">El menú está vacío</p>
                      <button onClick={() => setIsAddRecipeOpen(true)} className="mt-4 text-indigo-400 hover:text-indigo-300 font-bold uppercase text-[10px] tracking-widest">
                        + Agregar Platos Ahora
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* VISTA IMPRESIÓN */}
            <div className="hidden print:block space-y-4">
              {/* Cabecera común de impresión con logos */}
              <div className="flex justify-between items-center border-b-2 border-slate-900 pb-2 mb-4 break-inside-avoid">
                <div className="flex items-center gap-4">
                  {settings.instituteLogo ? <img src={settings.instituteLogo} className="h-12 object-contain" /> : <div className="h-12 w-12 bg-slate-100 flex items-center justify-center text-[8px]">LOGO</div>}
                  <div className="flex flex-col">
                    <h1 className="text-xl font-black uppercase tracking-tighter leading-none">{settings.instituteName}</h1>
                    <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Dpt. Hostelería y Turismo</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-[8px] font-black uppercase tracking-widest text-slate-400">Profesor Responsable</p>
                  <p className="text-sm font-black uppercase">{settings.teacherName}</p>
                  {settings.teacherLogo && <img src={settings.teacherLogo} className="h-8 w-auto object-contain ml-auto mt-1 opacity-50" />}
                </div>
              </div>

              <div className="mb-4">
                <h2 className="text-2xl font-black uppercase mb-1 leading-none">{title}</h2>
                <div className="flex gap-4 text-xs uppercase font-bold text-slate-600 border-l-2 border-indigo-500 pl-2 bg-indigo-50 p-1 w-full">
                  <span><Calendar size={12} className="inline mr-1" /> {new Date(date).toLocaleDateString()}</span>
                  <span><Users size={12} className="inline mr-1" /> {pax} PAX</span>
                </div>
              </div>

              {/* 1. Resumen de Pedido - COMPACTO */}
              <div className="break-inside-avoid page-break-after-always">
                <h2 className="text-sm font-black uppercase border-b border-slate-200 pb-1 mb-3 flex items-center gap-2">
                  <ShoppingCart size={14} /> Lista de Pedido
                </h2>
                <div className="columns-3 gap-4 text-[10px] leading-tight">
                  {Object.entries(groupedShoppingList).map(([family, items]) => (
                    <div key={family} className="break-inside-avoid mb-4 bg-slate-50 p-2 rounded border border-slate-100">
                      <h3 className="font-black uppercase text-slate-900 border-b border-slate-200 pb-0.5 mb-1.5 bg-white px-1 rounded inline-block text-[9px]">{family}</h3>
                      <ul className="space-y-0.5 pl-1">
                        {items.map(item => (
                          <li key={item.id} className="flex justify-between border-b border-dotted border-slate-300 pb-0.5">
                            <span className="font-medium text-slate-700 truncate pr-2">{item.name}</span>
                            <span className="font-black text-slate-900 whitespace-nowrap">{formatNormalized(item.quantity, item.unit)}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>

              {/* 2. Recetas - COMPACTO */}
              {menuItems.map(item => {
                const r = recipes.find(rec => rec.id === item.recipeId);
                if (!r) return null;
                return (
                  <div key={item.recipeId} className="break-before-page pt-4">
                    <div className="flex justify-between items-end border-b border-black pb-1 mb-4">
                      <div>
                        <span className="text-[8px] font-black uppercase tracking-widest text-slate-400 block mb-0.5">FICHA DE PRODUCCIÓN</span>
                        <h2 className="text-2xl font-black uppercase leading-none">{r.name}</h2>
                      </div>
                      <div className="text-right">
                        <span className="text-[8px] font-black uppercase tracking-widest text-slate-400 block">Producción Real</span>
                        <span className="text-lg font-black leading-none">{item.customPax} PAX</span>
                      </div>
                    </div>

                    <div className="flex gap-6 mb-4">
                      <div className="flex-1">
                        {/* Ingredients Section - Uses Verified/Custom ingredients if available, else standard */}
                        <h3 className="font-black uppercase mb-2 text-xs bg-slate-100 p-1 rounded">Ingredientes Ajustados</h3>
                        <ul className="columns-2 text-[9px] gap-4">
                          {(item.customIngredients || getRecipeIngredientsForPax(r, item.customPax)).map((ing, i) => (
                            <li key={i} className="mb-0.5 flex justify-between border-b border-slate-50 pb-0.5 break-inside-avoid">
                              <span className="truncate pr-2">{ing.name}</span>
                              <b>{formatNormalized(parseQuantity(ing.quantity), normalizeToBasics(parseQuantity(ing.quantity), ing.unit).base)}</b>
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div className="flex-1">
                        {/* Checklist Section */}
                        <h3 className="font-black uppercase mb-2 text-xs bg-slate-100 p-1 rounded">
                          Checklist Elaboración
                        </h3>
                        <div className="grid grid-cols-1 gap-0 border border-slate-200 rounded overflow-hidden">
                          {item.checklist.map((check, idx) => (
                            <div key={check.id} className={`flex items-start gap-2 text-[10px] p-1.5 ${idx !== item.checklist.length - 1 ? 'border-b border-slate-100' : ''}`}>
                              <div className="w-3 h-3 border border-slate-300 rounded bg-white shrink-0 mt-0.5"></div>
                              <span className="font-bold uppercase text-slate-700 leading-tight">{check.text}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="space-y-8 print:hidden">
            {/* Dashboard Layout - Same as before */}
            <div className="flex justify-between items-center bg-white p-6 rounded-[2rem] shadow-sm border border-slate-100">
              <div className="flex gap-4">
                <div className="text-center p-4 bg-indigo-50 rounded-2xl">
                  <p className="text-[10px] font-black uppercase text-indigo-400">Total Menús</p>
                  <p className="text-2xl font-black text-indigo-900">{savedMenus.length}</p>
                </div>
              </div>
              <button
                onClick={handleStartNew}
                className="px-8 py-4 bg-indigo-600 text-white rounded-2xl hover:bg-indigo-500 flex items-center gap-3 shadow-xl shadow-indigo-500/20 font-black uppercase text-[11px] tracking-widest transition-all active:scale-95"
              >
                <Plus size={20} /> Crear Nuevo Servicio
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {savedMenus.map(menu => (
                <div key={menu.id} className="bg-white rounded-[2rem] shadow-sm hover:shadow-xl transition-all duration-500 border border-slate-100 p-6 space-y-6 group">
                  <div className="flex justify-between items-start">
                    <div className="p-4 bg-indigo-50 rounded-2xl text-indigo-600 group-hover:scale-110 transition-transform">
                      <Calendar size={24} />
                    </div>
                    <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button onClick={() => confirm('¿Eliminar este menú?') && onDeleteMenu(menu.id)} className="p-2 text-rose-500 hover:bg-rose-50 rounded-lg transition-colors"><Trash2 size={18} /></button>
                    </div>
                  </div>
                  <div>
                    <h3 className="text-lg font-black uppercase tracking-tight text-slate-800 leading-none mb-2">{menu.title}</h3>
                    <div className="flex items-center gap-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">
                      <span className="flex items-center gap-1.5"><Users size={12} /> {menu.pax} PAX</span>
                      <span className="flex items-center gap-1.5"><Clock size={12} /> {new Date(menu.date).toLocaleDateString()}</span>
                    </div>
                  </div>
                  <div className="pt-4 border-t border-slate-50 flex items-center justify-between">
                    <button onClick={() => handleEdit(menu)} className="w-full bg-slate-900 text-white py-3 rounded-xl font-black uppercase text-[10px] tracking-widest hover:bg-slate-800 transition-colors flex items-center justify-center gap-2">
                      <Edit3 size={12} /> Gestionar Menú
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* --- MODAL ADD RECIPE --- */}
      {isAddRecipeOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 md:p-8 print:hidden">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setIsAddRecipeOpen(false)}></div>
          <div className="bg-white w-full max-w-3xl rounded-[2.5rem] shadow-2xl relative z-10 flex flex-col max-h-[80vh] overflow-hidden">
            <div className="p-6 border-b border-slate-100 flex items-center gap-4">
              <Search className="text-slate-300" />
              <input
                type="text"
                placeholder="Buscar plato para añadir..."
                autoFocus
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="w-full text-xl font-black uppercase text-slate-800 outline-none"
              />
              <button onClick={() => setIsAddRecipeOpen(false)} className="p-2 hover:bg-slate-100 rounded-full"><X /></button>
            </div>
            <div className="p-6 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50/50">
              {filteredRecipes.map(recipe => {
                const isAdded = menuItems.some(i => i.recipeId === recipe.id);
                return (
                  <button
                    key={recipe.id}
                    onClick={() => addRecipeToMenu(recipe.id)}
                    disabled={isAdded}
                    className={`flex items-center gap-4 p-4 rounded-2xl border text-left transition-all ${isAdded ? 'opacity-50 grayscale bg-slate-100 border-slate-200' : 'bg-white border-slate-200 hover:border-indigo-500 hover:shadow-md'}`}
                  >
                    <div className="w-16 h-16 rounded-xl bg-slate-100 overflow-hidden shrink-0">
                      {recipe.photo ? <img src={recipe.photo} className="w-full h-full object-cover" /> : <ChefHat className="w-full h-full p-4 text-slate-200" />}
                    </div>
                    <div>
                      <h4 className="text-[11px] font-black uppercase text-slate-800 leading-tight mb-1">{recipe.name}</h4>
                      <span className="text-[8px] font-bold text-slate-400 uppercase tracking-widest">{isAdded ? 'YA AÑADIDO' : 'AÑADIR AL MENÚ'}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* --- MODAL VERIFICACIÓN RECETA --- */}
      {verifyingRecipe && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 md:p-8">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setVerifyingRecipe(null)}></div>
          <div className="bg-white w-full max-w-4xl rounded-[2.5rem] shadow-2xl relative z-10 flex flex-col max-h-[90vh] overflow-hidden">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-indigo-50">
              <div>
                <h3 className="text-lg font-black text-slate-800 uppercase tracking-tight">Verificar Ficha</h3>
                <p className="text-[10px] font-black text-indigo-500 uppercase tracking-widest">
                  {recipes.find(r => r.id === verifyingRecipe.recipeId)?.name}
                </p>
              </div>
              <button onClick={() => setVerifyingRecipe(null)} className="p-2 hover:bg-white rounded-xl transition-colors"><X size={24} className="text-slate-400" /></button>
            </div>

            <div className="p-8 overflow-y-auto flex-grow space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                <div>
                  <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4 flex items-center gap-2"><ShoppingCart size={12} /> Modificar Ingredientes ({verifyingRecipe.customPax} Pax)</h4>
                  <p className="text-[10px] text-slate-400 mb-2">Edita cantidades o añade extras SOLO para este servicio.</p>

                  <div className="bg-slate-50 border border-slate-100 rounded-2xl overflow-hidden max-h-[400px] overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-100 text-[9px] text-slate-500 font-bold uppercase tracking-widest">
                        <tr>
                          <th className="p-3">Ingrediente</th>
                          <th className="p-3 w-20">Cant.</th>
                          <th className="p-3 w-16">Ud.</th>
                          <th className="p-3 w-8"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {tempIngredients.map((ing, i) => (
                          <tr key={i} className="group hover:bg-white transition-colors">
                            <td className="p-2">
                              <input
                                type="text"
                                value={ing.name}
                                onChange={e => updateTempIngredient(i, 'name', e.target.value)}
                                className="w-full bg-transparent border-none outline-none font-medium text-slate-700 focus:text-indigo-600"
                              />
                            </td>
                            <td className="p-2">
                              <input
                                type="text" // Use text to allow decimals easily
                                value={ing.quantity}
                                onChange={e => updateTempIngredient(i, 'quantity', e.target.value)}
                                className="w-full bg-slate-100 rounded px-2 py-1 text-center font-bold text-slate-800 focus:bg-white focus:ring-1 focus:ring-indigo-500 outline-none"
                              />
                            </td>
                            <td className="p-2">
                              <input
                                type="text"
                                value={ing.unit}
                                onChange={e => updateTempIngredient(i, 'unit', e.target.value)}
                                className="w-full bg-transparent text-center text-slate-500 font-bold outline-none"
                              />
                            </td>
                            <td className="p-2 text-center">
                              <button onClick={() => removeTempIngredient(i)} className="text-slate-300 hover:text-rose-500 transition-colors"><Trash2 size={14} /></button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <button onClick={addTempIngredient} className="w-full p-3 text-[10px] font-bold uppercase text-indigo-500 hover:bg-indigo-50 transition-colors flex items-center justify-center gap-2">
                      <Plus size={14} /> Añadir Ingrediente Extra
                    </button>
                  </div>
                </div>

                <div className="space-y-6">
                  {/* PAX */}
                  <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 flex justify-between items-center">
                    <div>
                      <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1"><Users size={12} className="inline mr-1" /> PAX Objetivo</label>
                      <p className="text-[10px] text-slate-500 leading-tight">Cambiar esto recalculará los ingredientes si no has editado manualmente.</p>
                    </div>
                    <input
                      type="number"
                      value={verifyingRecipe.customPax}
                      onChange={e => setVerifyingRecipe({ ...verifyingRecipe, customPax: Number(e.target.value) })}
                      className="text-2xl font-black text-center text-slate-800 bg-white border border-slate-200 rounded-xl px-2 py-1 w-24 focus:ring-2 focus:ring-indigo-500 outline-none"
                    />
                  </div>

                  {/* CHECKLIST */}
                  <div>
                    <div className="flex justify-between items-end mb-4">
                      <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest"><ClipboardList size={12} className="inline mr-1" /> Checklist de Elaboración</label>
                      <button onClick={addChecklistItem} className="text-[10px] font-bold text-indigo-600 uppercase hover:text-indigo-800 flex items-center gap-1 bg-indigo-50 px-3 py-1 rounded-lg">
                        <Plus size={12} /> Agregar Tarea
                      </button>
                    </div>
                    <div className="space-y-2 border border-slate-100 rounded-2xl p-4 max-h-[250px] overflow-y-auto">
                      {verifyingRecipe.checklist.map((item) => (
                        <div key={item.id} className="flex gap-2 items-center group">
                          <input
                            type="checkbox"
                            checked={item.isChecked}
                            onChange={e => updateChecklistItem(item.id, { isChecked: e.target.checked })}
                            className="w-5 h-5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          <input
                            type="text"
                            value={item.text}
                            onChange={e => updateChecklistItem(item.id, { text: e.target.value })}
                            className="flex-1 bg-transparent border-b border-transparent hover:border-slate-200 focus:border-indigo-300 outline-none text-sm py-1 font-medium text-slate-700"
                          />
                          <button onClick={() => removeChecklistItem(item.id)} className="opacity-0 group-hover:opacity-100 text-rose-400 hover:text-rose-600 p-1"><X size={14} /></button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-6 border-t border-slate-100 flex justify-end gap-3 bg-slate-50">
              <button onClick={() => setVerifyingRecipe(null)} className="px-6 py-3 text-slate-500 font-bold uppercase text-xs hover:text-slate-800">Cancelar</button>
              <button onClick={saveVerification} className="px-6 py-3 bg-emerald-500 text-white rounded-xl font-black uppercase text-xs shadow-lg hover:bg-emerald-600 flex items-center gap-2">
                <CheckCircle2 size={16} /> Confirmar y Verificar
              </button>
            </div>
          </div>
        </div>
      )}


      {/* --- MODAL LISTA DE COMPRA --- */}
      {showShoppingList && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 md:p-8 print:hidden">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setShowShoppingList(false)}></div>
          <div className="bg-white w-full max-w-4xl rounded-[2.5rem] shadow-2xl relative z-10 flex flex-col max-h-[90vh] overflow-hidden">
            <div className="p-8 border-b border-slate-100 flex justify-between items-center bg-emerald-50/50">
              <div className="flex items-center gap-4">
                <div className="p-3 bg-emerald-500 text-white rounded-2xl shadow-lg shadow-emerald-500/20">
                  <ShoppingCart size={24} />
                </div>
                <div>
                  <h3 className="text-xl font-black text-slate-800 uppercase tracking-tight">Lista de Compra Consolidada</h3>
                  <p className="text-[10px] font-black text-emerald-600 uppercase tracking-[0.2em]">{title || 'Borrador'}</p>
                </div>
              </div>
              <button onClick={() => setShowShoppingList(false)} className="p-2 hover:bg-white rounded-xl transition-colors"><X size={24} className="text-slate-400" /></button>
            </div>

            <div className="p-8 overflow-y-auto flex-grow bg-slate-50/50">
              <div className="flex justify-end mb-4 gap-2">
                <button onClick={addShoppingItem} className="bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 px-4 py-2 rounded-xl text-xs font-black uppercase flex items-center gap-2 shadow-sm">
                  <Plus size={14} /> Añadir Producto
                </button>
                <button onClick={() => window.print()} className="bg-slate-800 text-white px-4 py-2 rounded-xl text-xs font-black uppercase flex items-center gap-2 shadow-lg hover:bg-slate-700">
                  <Printer size={14} /> Imprimir PDF
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                {Object.entries(groupedShoppingList).map(([family, items]) => (
                  <div key={family} className="bg-white p-5 rounded-2xl shadow-sm border border-slate-100">
                    <h4 className="font-black text-slate-400 uppercase tracking-widest text-[10px] mb-4 border-b border-slate-100 pb-2 flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-400"></span> {family}
                    </h4>
                    <div className="space-y-3">
                      {items.map(item => (
                        <div key={item.id} className="flex flex-col gap-1 group border-b border-slate-50 pb-2 last:border-0">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-3">
                              <input
                                type="checkbox"
                                checked={!!item.isChecked}
                                onChange={() => toggleShoppingItemCheck(item.id)}
                                className="w-4 h-4 rounded border-slate-300 text-emerald-500 focus:ring-emerald-500"
                              />
                              {item.isManual ? (
                                <input
                                  type="text"
                                  value={item.name}
                                  onChange={e => updateShoppingItem(item.id, { name: e.target.value })}
                                  className="text-xs font-bold text-slate-700 bg-transparent border-b border-transparent focus:border-emerald-300 outline-none w-32"
                                />
                              ) : (
                                <span className={`text-xs font-bold uppercase text-slate-700 ${item.isChecked ? 'line-through opacity-50' : ''}`}>{item.name}</span>
                              )}
                            </div>
                            <div className="flex items-center bg-slate-50 rounded-lg px-2 py-1">
                              <input
                                type="number"
                                value={item.quantity}
                                onChange={(e) => updateShoppingItem(item.id, { quantity: Number(e.target.value) })}
                                className="w-12 bg-transparent text-right text-xs font-black outline-none"
                                onClick={(e) => e.stopPropagation()}
                              />
                              <span className="text-[9px] text-slate-400 font-bold ml-1 w-6">{item.unit}</span>
                            </div>
                          </div>
                          {/* Family Editor Dropdown */}
                          <div className="pl-7">
                            <select
                              value={item.family}
                              onChange={e => updateShoppingItem(item.id, { family: e.target.value })}
                              className="text-[9px] text-slate-400 uppercase tracking-widest w-full bg-transparent outline-none hover:text-emerald-500 focus:text-emerald-600 transition-colors cursor-pointer appearance-none"
                            >
                              {availableFamilies.map(fam => (
                                <option key={fam} value={fam}>{fam}</option>
                              ))}
                            </select>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-8 border-t border-slate-100 flex justify-end gap-3 bg-white">
              {!customShoppingList && (
                <div className="flex-1 flex items-center text-amber-600 text-xs font-bold bg-amber-50 px-4 rounded-xl">
                  <AlertCircle size={16} className="mr-2" /> Edita cualquier item para personalizar la lista fija.
                </div>
              )}
              <button
                onClick={() => setShowShoppingList(false)}
                className="px-8 py-4 bg-slate-900 text-white rounded-2xl font-black uppercase text-[11px] tracking-widest hover:bg-slate-800 shadow-xl transition-all active:scale-95"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
