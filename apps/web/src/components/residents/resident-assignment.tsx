'use client';

import { Popover } from '@base-ui/react/popover';
import { useQueryClient } from '@tanstack/react-query';
import { KeyRound, LoaderCircle } from 'lucide-react';
import { useId, useState } from 'react';
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@/components/ui/combobox';
import { getApiErrorMessage } from '@/lib/api/fetch';
import {
  getResidentsFindAllQueryKey,
  useBuildingsFindAllWithApartments,
  useResidentsAssignApartment,
  useResidentsUnassignApartment,
} from '@/lib/api/generated';
import type { ResidentListItem } from '@/lib/api/models';

const actionClassName =
  'inline-flex min-h-9 items-center gap-2 rounded-md border border-[#dfe5ed] bg-white px-3 text-sm font-medium text-[#344054] enabled:hover:bg-[#f6f8fb] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6ea8ff] disabled:opacity-50';

type LocationOption = { id: string; label: string };

export function ResidentUnassignment({ resident }: { resident: ResidentListItem }) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const queryKey = getResidentsFindAllQueryKey();
  const unassign = useResidentsUnassignApartment({
    mutation: {
      onSuccess: async (updated) => {
        await queryClient.cancelQueries({ queryKey });
        setOpen(false);
        queryClient.setQueryData<ResidentListItem[]>(queryKey, (current) =>
          current?.map((item) => (item.id === updated.id ? updated : item)),
        );
        void queryClient.invalidateQueries({ queryKey });
      },
    },
  });

  return (
    <Popover.Root
      modal="trap-focus"
      open={open}
      onOpenChange={(nextOpen) => {
        if (unassign.isPending) return;
        if (nextOpen) unassign.reset();
        setOpen(nextOpen);
      }}
    >
      <Popover.Trigger
        type="button"
        aria-label={'Odepnij od mieszkania: ' + resident.name}
        title="Odepnij od mieszkania"
        className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-[#526077] hover:bg-[#fff2f1] hover:text-[#a03830] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6ea8ff]"
      >
        <span aria-hidden="true" className="relative inline-flex">
          <KeyRound size={16} />
          <span className="absolute left-0 top-1/2 h-0.5 w-full -translate-y-1/2 rotate-45 rounded-full bg-current shadow-[0_0_0_1px_white]" />
        </span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="start" sideOffset={8} className="z-50">
          <Popover.Popup
            aria-busy={unassign.isPending}
            className="max-h-(--available-height) w-80 max-w-(--available-width) space-y-3 overflow-y-auto rounded-xl border border-[#e5eaf1] bg-white p-4 text-sm text-[#526077]"
          >
            <Popover.Title className="font-semibold text-[#263448]">
              Odepnij od mieszkania
            </Popover.Title>
            <Popover.Description className="wrap-break-word">
              Usunąć przypisanie mieszkańca {resident.name} do mieszkania {resident.apartmentNumber}?
            </Popover.Description>
            {unassign.isError && (
              <p role="alert" className="text-[#a03830]">
                {getApiErrorMessage(unassign.error)}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Popover.Close
                type="button"
                disabled={unassign.isPending}
                className={actionClassName}
              >
                Anuluj
              </Popover.Close>
              <button
                type="button"
                disabled={unassign.isPending}
                onClick={() => unassign.mutate({ id: resident.id })}
                className={actionClassName + ' border-[#e6c4c1] text-[#a03830] enabled:hover:bg-[#fff2f1]'}
              >
                {unassign.isPending ? 'Odpinanie…' : 'Odepnij'}
              </button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function ResidentAssignment({
  residentId,
  residentName,
}: {
  residentId: string;
  residentName: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        type="button"
        aria-label={'Przypisz mieszkanie: ' + residentName}
        className={actionClassName}
      >
        <KeyRound
          size={15}
          className="shrink-0 text-[#0866f5]"
          aria-hidden="true"
        />
        Przypisz mieszkanie
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="start" sideOffset={8} className="z-50">
          <Popover.Popup className="max-h-(--available-height) w-80 max-w-(--available-width) overflow-y-auto rounded-xl border border-[#e5eaf1] bg-white p-4 text-sm text-[#526077]">
            <Popover.Title className="mb-3 text-sm font-semibold text-[#263448]">
              Przypisz mieszkanie
            </Popover.Title>
            <AssignmentFields
              residentId={residentId}
              onClose={() => setOpen(false)}
            />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

function AssignmentFields({
  residentId,
  onClose,
}: {
  residentId: string;
  onClose: () => void;
}) {
  const id = useId();
  const queryClient = useQueryClient();
  const query = useBuildingsFindAllWithApartments();
  const assignApartment = useResidentsAssignApartment();
  const [buildingId, setBuildingId] = useState<string | null>(null);
  const [apartmentId, setApartmentId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const buildings = query.data ?? [];
  const selectedBuilding = buildings.find(
    (building) => building.id === buildingId,
  );
  const buildingOptions = buildings.map(({ id, name, address }) => ({
    id,
    label: name + ' — ' + address,
  }));
  const apartmentOptions = (selectedBuilding?.apartments ?? []).map(
    ({ id, number }) => ({
      id,
      label: 'Mieszkanie ' + number,
    }),
  );
  const isSaving = assignApartment.isPending;

  async function saveAssignment() {
    if (!apartmentId || isSaving) return;
    setErrorMessage(null);
    try {
      const updated = await assignApartment.mutateAsync({
        id: residentId,
        data: { apartmentId },
      });
      queryClient.setQueryData<ResidentListItem[]>(
        getResidentsFindAllQueryKey(),
        (current) =>
          current?.map((item) => (item.id === updated.id ? updated : item)),
      );
      void queryClient.invalidateQueries({
        queryKey: getResidentsFindAllQueryKey(),
      });
      onClose();
    } catch (error) {
      setErrorMessage(getApiErrorMessage(error));
    }
  }

  return (
    <div className="space-y-3" aria-busy={isSaving}>
      {query.isPending ? (
        <p role="status">Ładowanie budynków…</p>
      ) : query.isError ? (
        <div className="space-y-2">
          <p role="alert" className="text-[#a03830]">
            {getApiErrorMessage(query.error)}
          </p>
          <button
            type="button"
            className={actionClassName}
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            Spróbuj ponownie
          </button>
        </div>
      ) : (
        <>
          <LocationCombobox
            id={id + '-building'}
            label="Budynek"
            placeholder={
              buildings.length ? 'Wybierz budynek' : 'Brak budynków do wyboru'
            }
            options={buildingOptions}
            selectedId={buildingId}
            disabled={isSaving}
            onSelect={(nextBuildingId) => {
              setBuildingId(nextBuildingId);
              setApartmentId(null);
              setErrorMessage(null);
            }}
          />
          <LocationCombobox
            key={buildingId}
            id={id + '-apartment'}
            label="Mieszkanie"
            placeholder={
              !selectedBuilding
                ? 'Najpierw wybierz budynek'
                : apartmentOptions.length
                  ? 'Wybierz mieszkanie'
                  : 'Brak mieszkań w budynku'
            }
            options={apartmentOptions}
            selectedId={apartmentId}
            disabled={isSaving}
            onSelect={(nextApartmentId) => {
              setApartmentId(nextApartmentId);
              setErrorMessage(null);
            }}
          />
        </>
      )}
      {errorMessage && (
        <p role="alert" className="text-xs text-[#a03830]">
          {errorMessage}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={!apartmentId || isSaving || query.isPending || query.isError}
          onClick={() => void saveAssignment()}
          className="inline-flex min-h-9 items-center justify-center gap-2 rounded-md bg-[#0866f5] px-3 text-sm font-medium text-white enabled:hover:bg-[#0057dc] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6ea8ff] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSaving ? (
            <>
              <LoaderCircle
                size={15}
                className="animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
              Zapisywanie…
            </>
          ) : (
            'Zapisz przypisanie'
          )}
        </button>
        <Popover.Close
          type="button"
          disabled={isSaving}
          className={actionClassName}
        >
          Anuluj
        </Popover.Close>
      </div>
    </div>
  );
}

function LocationCombobox({
  id,
  label,
  placeholder,
  options,
  selectedId,
  disabled = false,
  onSelect,
}: {
  id: string;
  label: string;
  placeholder: string;
  options: LocationOption[];
  selectedId: string | null;
  disabled?: boolean;
  onSelect: (id: string | null) => void;
}) {
  const isDisabled = disabled || !options.length;

  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block font-medium text-[#344054]">
        {label}
      </label>
      <Combobox
        items={options}
        value={options.find((option) => option.id === selectedId) ?? null}
        itemToStringValue={(option) => option.label}
        isItemEqualToValue={(option, selected) => option.id === selected.id}
        onValueChange={(option) => onSelect(option?.id ?? null)}
        disabled={isDisabled}
        openOnInputClick
      >
        <ComboboxInput
          id={id}
          className="h-9 w-full rounded-md border-[#dfe5ed] bg-white"
          placeholder={placeholder}
          disabled={isDisabled}
        />
        <ComboboxContent className="min-w-0 motion-reduce:animate-none">
          <ComboboxList>
            {(option: LocationOption) => (
              <ComboboxItem
                key={option.id}
                value={option}
                className="min-h-9 px-3"
              >
                <span className="min-w-0 wrap-break-word">{option.label}</span>
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </div>
  );
}
