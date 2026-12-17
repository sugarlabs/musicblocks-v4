import React from 'react';
import CategoryGrid from './categoryGrid';
import { PaletteMode } from '../utils/categories';

interface SidebarProps {
  selected?: string;
  onSelect: (id: string) => void;
  query: string;
  onQueryChange: (q: string) => void;
  mode: PaletteMode;
  onModeChange: (mode: PaletteMode) => void;
}

/**
 * Sidebar
 */
const Sidebar: React.FC<SidebarProps> = ({ selected, onSelect, mode }) => {
  return (
    <div className="palette-sidebar">
      <CategoryGrid selected={selected} onSelect={onSelect} mode={mode} />
    </div>
  );
};

export default Sidebar;
