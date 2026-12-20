import { createContext, useContext, useState, useEffect, useCallback } from "react";
import { api } from "@/lib/api";

const MedicineContext = createContext(undefined);

export const MedicineProvider = ({ children }) => {
  const [medicines, setMedicines] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchMedicines = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await api.getMedicines();
      setMedicines(data);
    } catch (err) {
      setError(err.message || "Failed to load medicines.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMedicines();
  }, [fetchMedicines]);

  const categories = [...new Set(medicines.map((m) => m.category))];

  const addMedicine = async (payload) => {
    const created = await api.createMedicine(payload);
    setMedicines((prev) => [...prev, created]);
    return created;
  };

  const updateMedicine = async (id, updates) => {
    const updated = await api.updateMedicine(id, updates);
    setMedicines((prev) => prev.map((m) => (m._id === id ? updated : m)));
    return updated;
  };

  const deleteMedicine = async (id) => {
    await api.deleteMedicine(id);
    setMedicines((prev) => prev.filter((m) => m._id !== id));
  };

  return (
    <MedicineContext.Provider
      value={{
        medicines,
        loading,
        error,
        categories,
        fetchMedicines,
        addMedicine,
        updateMedicine,
        deleteMedicine,
      }}
    >
      {children}
    </MedicineContext.Provider>
  );
};

export const useMedicines = () => {
  const context = useContext(MedicineContext);
  if (!context) throw new Error("useMedicines must be used within a MedicineProvider");
  return context;
};
