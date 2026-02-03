import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';

export function useCloudSync<T>(key: string, initialValue: T): [T, (value: T | ((val: T) => T)) => void, boolean] {
    const [storedValue, setStoredValue] = useState<T>(initialValue);
    const [loading, setLoading] = useState(true);

    // 1. Initial Load from Supabase
    useEffect(() => {
        async function loadData() {
            try {
                setLoading(true);
                const { data, error } = await supabase
                    .from('store')
                    .select('value')
                    .eq('key', key)
                    .single();

                if (error && error.code !== 'PGRST116') { // PGRST116 is "no rows found"
                    console.error(`Error loading cloud key "${key}":`, error);
                }

                if (data?.value) {
                    setStoredValue(data.value);
                } else {
                    // If no data in cloud, check localStorage as fallback (for migration)
                    const localItem = window.localStorage.getItem(key);
                    if (localItem) {
                        const localValue = JSON.parse(localItem);
                        setStoredValue(localValue);
                        // Auto-upload local data to cloud
                        await supabase.from('store').upsert({ key, value: localValue });
                    }
                }
            } catch (err) {
                console.warn('Cloud load failed, using local fallback:', err);
            } finally {
                setLoading(false);
            }
        }

        loadData();
    }, [key]);

    // 2. Set Value (Update Local and Cloud)
    const setValue = async (value: T | ((val: T) => T)) => {
        try {
            const valueToStore = value instanceof Function ? value(storedValue) : value;
            setStoredValue(valueToStore);

            // Update LocalStorage (offline support)
            window.localStorage.setItem(key, JSON.stringify(valueToStore));

            // Update Supabase
            const { error } = await supabase
                .from('store')
                .upsert({ key, value: valueToStore, updated_at: new Date().toISOString() });

            if (error) console.error(`Error saving cloud key "${key}":`, error);
        } catch (error) {
            console.warn(`Error setting key “${key}”:`, error);
        }
    };

    return [storedValue, setValue, loading];
}
