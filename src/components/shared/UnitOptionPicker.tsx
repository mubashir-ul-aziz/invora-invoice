import { Feather } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';

import { DropdownPicker } from '@/components/business/DropdownPicker';
import { ActionButton } from '@/components/businessCard/ActionButton';
import { FormField, accessibleFieldName, hiddenFromScreenReader } from '@/components/businessCard/FormField';
import {
  baseUnitOptionsFor,
  buildUnitDropdownSections,
  mergeUnitOptions,
  type UnitFieldKind,
} from '@/domain/invoiceType/customUnits';
import { useCustomUnitsStore } from '@/state/customUnitsStore';
import { toast } from '@/state/toastStore';
import { MIN_TOUCH_TARGET } from '@/theme/colors';
import { surfaces } from '@/theme/surfaces';
import { makeStyles, useTheme } from '@/theme/theme';

/** Sentinel chip value that opens the "Add custom unit" prompt instead of selecting a real unit. */
const ADD_CUSTOM_UNIT = '__add_custom_unit__';

interface Props {
  label: string;
  /** Which unit dropdown this is — decides the fixed base options and which business-added list to read/extend. */
  kind: UnitFieldKind;
  value: string;
  onChange: (value: string) => void;
  testID?: string;
  /**
   * Appended to every option's label, without changing its stored value —
   * e.g. `'²'` so an AREA total's length-unit picker reads "m²"/"ft²". When
   * set, "+ Add custom unit" is hidden: a new unit typed here would be saved
   * as a *length* unit, which the powered label would misrepresent.
   */
  labelSuffix?: string;
  /**
   * Invoice lines: show a sectioned list — this field's own units first, then
   * an expandable "All Units" section with every other unit list grouped by
   * pricing method (see `buildUnitDropdownSections`), then "+ Add custom unit"
   * pinned at the bottom. Off (the plain dropdown) everywhere else.
   */
  showAllUnits?: boolean;
  /** Muted text shown in the sectioned trigger while no unit is chosen (e.g. "Select unit"). */
  placeholder?: string;
}

/**
 * A unit dropdown that always offers "+ Add custom unit" alongside the fixed
 * catalog (`baseUnitOptionsFor`) and any units this business already added —
 * used everywhere a Unit/Weight unit/Dimension unit/Time unit is picked (item
 * catalog, invoice lines). Picking "+ Add custom unit" opens a small prompt;
 * saving it persists the unit via `customUnitsStore` (so it's available next
 * time, for every field of this kind — see `BusinessRepository.addCustomUnit`)
 * and immediately selects it.
 */
export function UnitOptionPicker({ label, kind, value, onChange, testID, labelSuffix, showAllUnits, placeholder }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const { units, load, addUnit } = useCustomUnitsStore();
  const [listOpen, setListOpen] = useState(false);
  const [allUnitsExpanded, setAllUnitsExpanded] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [draftError, setDraftError] = useState<string | undefined>(undefined);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const baseOptions = baseUnitOptionsFor(kind);
  const options = mergeUnitOptions(baseOptions, units[kind] ?? []);

  const handleChange = (selected: string) => {
    if (selected === ADD_CUSTOM_UNIT) {
      setDraft('');
      setDraftError(undefined);
      setModalOpen(true);
      return;
    }
    onChange(selected);
  };

  const closeModal = () => {
    setModalOpen(false);
    setDraftError(undefined);
  };

  const handleSaveCustomUnit = async () => {
    const trimmed = draft.trim();
    if (!trimmed) {
      setDraftError('Enter a unit name.');
      return;
    }
    // "ROLL" when "roll" already exists (or "KG" for kg): select the existing unit, as typed in the list, instead
    // of putting a second spelling on the line (QA BUG-08), and say so.
    const existing = findExistingUnit(trimmed);
    if (existing) {
      onChange(existing.value);
      closeModal();
      toast.info({ title: 'Unit already exists', message: `"${existing.label}" was selected.` });
      return;
    }
    await addUnit(kind, trimmed);
    onChange(trimmed);
    closeModal();
  };

  const findExistingUnit = (name: string) => {
    const wanted = name.toLowerCase();
    const candidates = [...options, ...(showAllUnits ? buildUnitDropdownSections(kind, units).others.flatMap((group) => group.options) : [])];
    return candidates.find(
      (option) =>
        option.value !== ADD_CUSTOM_UNIT &&
        (option.value.trim().toLowerCase() === wanted || option.label.trim().toLowerCase() === wanted),
    );
  };

  const sections = showAllUnits ? buildUnitDropdownSections(kind, units) : null;
  const suffixed = (option: { value: string; label: string }) => `${option.label}${labelSuffix ?? ''}`;
  const valueInOthers =
    !!sections && sections.others.some((group) => group.options.some((option) => option.value === value));

  const openList = () => {
    // Open "All Units" straight away when the line already uses one of its units, so the tick is visible.
    setAllUnitsExpanded(valueInOthers);
    setListOpen(true);
  };
  const closeList = () => setListOpen(false);
  const selectFromList = (selected: string) => {
    closeList();
    handleChange(selected);
  };

  const renderOption = (option: { value: string; label: string }, displayLabel: string) => {
    const selected = option.value === value;
    return (
      <Pressable
        key={option.value}
        accessibilityRole="button"
        accessibilityLabel={displayLabel}
        accessibilityState={{ selected }}
        testID={testID ? `${testID}-option-${option.value}` : undefined}
        onPress={() => selectFromList(option.value)}
        style={({ pressed }) => [
          styles.option,
          selected && styles.optionSelected,
          pressed && !selected && styles.optionPressed,
        ]}
      >
        <Text style={[styles.optionLabel, selected && styles.optionLabelSelected]}>
          {displayLabel}
        </Text>
        {selected && <Feather name="check" size={18} color={colors.primary} />}
      </Pressable>
    );
  };

  const triggerLabel = (() => {
    if (!sections) return '';
    const own = sections.current.find((option) => option.value === value);
    if (own) return suffixed(own);
    for (const group of sections.others) {
      const found = group.options.find((option) => option.value === value);
      if (found) return suffixed(found);
    }
    return value;
  })();

  return (
    <>
      {sections ? (
        <View style={styles.container} testID={testID}>
          <Text style={styles.label} {...hiddenFromScreenReader}>
            {label}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${accessibleFieldName(label)}, ${triggerLabel || 'none selected'}`}
            testID={testID ? `${testID}-trigger` : undefined}
            onPress={openList}
            style={({ pressed }) => [styles.trigger, pressed && styles.pressed]}
          >
            {triggerLabel ? (
              <Text style={styles.triggerLabel}>{triggerLabel}</Text>
            ) : (
              <Text style={styles.triggerPlaceholder} testID={testID ? `${testID}-placeholder` : undefined}>
                {placeholder ?? ''}
              </Text>
            )}
            <Feather name="chevron-down" size={18} color={colors.textMuted} />
          </Pressable>

          <Modal transparent animationType="fade" visible={listOpen} onRequestClose={closeList}>
            <Pressable style={styles.backdrop} onPress={closeList} testID={testID ? `${testID}-backdrop` : undefined}>
              <Pressable style={[styles.sheet, styles.listSheet]} onPress={() => undefined}>
                <Text style={styles.sheetTitle}>{label.replace(/\s*\*$/, '')}</Text>
                <ScrollView style={styles.listScroll} keyboardShouldPersistTaps="handled" testID={testID ? `${testID}-list` : undefined}>
                  {sections.current.map((option) => renderOption(option, suffixed(option)))}

                  {sections.others.length > 0 && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="All Units"
                      accessibilityState={{ expanded: allUnitsExpanded }}
                      testID={testID ? `${testID}-all-units` : undefined}
                      onPress={() => setAllUnitsExpanded((open) => !open)}
                      style={({ pressed }) => [styles.option, styles.allUnitsRow, pressed && styles.optionPressed]}
                    >
                      <Text style={styles.allUnitsLabel}>All Units</Text>
                      <Feather name={allUnitsExpanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.primary} />
                    </Pressable>
                  )}

                  {allUnitsExpanded &&
                    sections.others.map((group) => (
                      <View key={group.kind} testID={testID ? `${testID}-group-${group.kind}` : undefined}>
                        <Text style={styles.groupTitle}>{group.title}</Text>
                        {group.options.map((option) => renderOption(option, option.label))}
                      </View>
                    ))}
                </ScrollView>

                {!labelSuffix && (
                  // Outside the scroll area so it is always reachable, however long the list gets.
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Add custom unit"
                    testID={testID ? `${testID}-option-${ADD_CUSTOM_UNIT}` : undefined}
                    onPress={() => selectFromList(ADD_CUSTOM_UNIT)}
                    style={({ pressed }) => [styles.option, styles.addCustomRow, pressed && styles.optionPressed]}
                  >
                    <Text style={styles.addCustomLabel}>+ Add custom unit</Text>
                  </Pressable>
                )}
              </Pressable>
            </Pressable>
          </Modal>
        </View>
      ) : (
        <DropdownPicker
          label={label}
          options={
            labelSuffix
              ? options.map((option) => ({ value: option.value, label: `${option.label}${labelSuffix}` }))
              : [...options, { value: ADD_CUSTOM_UNIT, label: '+ Add custom unit' }]
          }
          value={value}
          onChange={handleChange}
          testID={testID}
        />
      )}

      <Modal transparent animationType="fade" visible={modalOpen} onRequestClose={closeModal}>
        {/* Shrinks above the keyboard so the centered sheet (and its input) stays in view. */}
        <KeyboardAvoidingView behavior="padding" style={styles.keyboardArea}>
          <Pressable style={styles.backdrop} onPress={closeModal} testID={testID ? `${testID}-custom-backdrop` : undefined}>
            {/* Swallow taps inside the sheet so they don't fall through to the backdrop's dismiss handler. */}
            <Pressable style={styles.sheet} onPress={() => undefined}>
              <Text style={styles.sheetTitle}>Add custom unit</Text>
              <FormField
                label="Unit name"
                value={draft}
                onChangeText={(text) => {
                  setDraft(text);
                  setDraftError(undefined);
                }}
                error={draftError}
                placeholder="e.g. roll, sqft, bag"
                autoFocus
                testID={testID ? `${testID}-custom-input` : undefined}
              />
              <View style={styles.sheetActions}>
                <ActionButton label="Cancel" onPress={closeModal} testID={testID ? `${testID}-custom-cancel` : undefined} />
                <ActionButton
                  label="Add"
                  variant="primary"
                  onPress={handleSaveCustomUnit}
                  testID={testID ? `${testID}-custom-save` : undefined}
                />
              </View>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const useStyles = makeStyles((colors) => ({
  keyboardArea: { flex: 1 },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    padding: 24,
  },
  sheet: {
    ...surfaces.modal(colors),
    padding: 16,
    gap: 14,
  },
  sheetTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  sheetActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },

  // Sectioned list (showAllUnits) — field + rows mirror DropdownPicker's look.
  container: { gap: 8 },
  label: { fontSize: 13, fontWeight: '600', color: colors.text },
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: colors.surface,
  },
  triggerLabel: { fontSize: 15, color: colors.text },
  triggerPlaceholder: { fontSize: 15, color: colors.textMuted },
  pressed: { opacity: 0.75 },
  listSheet: { gap: 4, maxHeight: '75%' },
  listScroll: { flexGrow: 0, flexShrink: 1 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: MIN_TOUCH_TARGET,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  optionPressed: { backgroundColor: colors.background },
  optionSelected: { backgroundColor: colors.background },
  optionLabel: { fontSize: 15, color: colors.text },
  optionLabelSelected: { fontWeight: '700', color: colors.primary },
  allUnitsRow: { marginTop: 4, borderTopWidth: 1, borderTopColor: colors.border, borderRadius: 0 },
  allUnitsLabel: { fontSize: 15, fontWeight: '700', color: colors.primary },
  groupTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    paddingHorizontal: 10,
    paddingTop: 12,
    paddingBottom: 2,
  },
  addCustomRow: { borderTopWidth: 1, borderTopColor: colors.border, borderRadius: 0, marginTop: 4 },
  addCustomLabel: { fontSize: 15, fontWeight: '600', color: colors.primary },
}));
