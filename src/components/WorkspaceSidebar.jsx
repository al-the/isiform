import React, { useEffect, useRef, useState } from 'react';
import {
  Plus,
  X,
  MoreHorizontal,
  Copy,
  Globe,
  PauseCircle,
  PlayCircle,
  Trash2,
  ChevronsUpDown,
  Check,
  Pencil,
  LayoutGrid,
  Briefcase,
  ExternalLink,
  LogOut,
  LogIn,
} from 'lucide-react';

export default function WorkspaceSidebar({
  isOpen,
  onClose,
  user,
  onSignIn,
  onSignOut,
  workspaces,
  activeWorkspaceId,
  onSelectWorkspace,
  onCreateWorkspace,
  onRenameWorkspace,
  onDeleteWorkspace,
  forms,
  workingForm,
  isPersistedInList,
  onSelectForm,
  onCreateBlankForm,
  onDuplicateForm,
  onTogglePublishForm,
  onDeleteForm,
  onOpenTemplates,
}) {
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);
  const [creatingWorkspace, setCreatingWorkspace] = useState(false);
  const [newWorkspaceName, setNewWorkspaceName] = useState('');
  const [renamingWorkspaceId, setRenamingWorkspaceId] = useState('');
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteWsId, setConfirmDeleteWsId] = useState('');
  const [openFormMenuId, setOpenFormMenuId] = useState('');
  const [busyMenuFormId, setBusyMenuFormId] = useState('');

  const drawerRef = useRef(null);
  const workspacePickerRef = useRef(null);

  useEffect(() => {
    if (!isOpen) {
      setWorkspaceMenuOpen(false);
      setCreatingWorkspace(false);
      setNewWorkspaceName('');
      setRenamingWorkspaceId('');
      setConfirmDeleteWsId('');
      setOpenFormMenuId('');
      return undefined;
    }

    const handlePointerDown = (e) => {
      if (workspacePickerRef.current && !workspacePickerRef.current.contains(e.target)) {
        setWorkspaceMenuOpen(false);
        setCreatingWorkspace(false);
        setRenamingWorkspaceId('');
        setConfirmDeleteWsId('');
      }
      if (openFormMenuId) {
        const target = e.target;
        const insideMenu = target.closest?.('[data-form-menu-root]');
        if (!insideMenu) {
          setOpenFormMenuId('');
        }
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (renamingWorkspaceId) {
          e.stopPropagation();
          setRenamingWorkspaceId('');
          return;
        }
        if (creatingWorkspace) {
          e.stopPropagation();
          setCreatingWorkspace(false);
          setNewWorkspaceName('');
          return;
        }
        if (workspaceMenuOpen) {
          e.stopPropagation();
          setWorkspaceMenuOpen(false);
          setConfirmDeleteWsId('');
          return;
        }
        if (openFormMenuId) {
          e.stopPropagation();
          setOpenFormMenuId('');
        }
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen, openFormMenuId, workspaceMenuOpen, renamingWorkspaceId, creatingWorkspace]);

  if (!isOpen) return null;

  const primaryWorkspaceId = workspaces[0]?.id || 'default';
  const activeWorkspace =
    workspaces.find((ws) => ws.id === activeWorkspaceId) || workspaces[0] || {
      id: primaryWorkspaceId,
      name: 'Personal',
    };

  const belongsToActiveWorkspace = (formWorkspaceId) => {
    const resolved = formWorkspaceId || primaryWorkspaceId;
    return resolved === activeWorkspace.id;
  };

  const visibleForms = forms.filter((f) => belongsToActiveWorkspace(f.workspaceId));
  const showUnsavedDraftRow =
    !isPersistedInList && belongsToActiveWorkspace(workingForm.workspaceId);

  const handleSubmitCreateWorkspace = async (e) => {
    e.preventDefault();
    const trimmed = newWorkspaceName.trim();
    if (!trimmed) return;
    await onCreateWorkspace(trimmed);
    setNewWorkspaceName('');
    setCreatingWorkspace(false);
    setWorkspaceMenuOpen(false);
  };

  const handleSubmitRenameWorkspace = async (e, wsId) => {
    e.preventDefault();
    const trimmed = renameDraft.trim();
    if (!trimmed) return;
    await onRenameWorkspace(wsId, trimmed);
    setRenamingWorkspaceId('');
    setRenameDraft('');
  };

  const handleMenuPublishToggle = async (formDoc) => {
    setBusyMenuFormId(formDoc.id);
    try {
      await onTogglePublishForm(formDoc);
      setOpenFormMenuId('');
    } finally {
      setBusyMenuFormId('');
    }
  };

  const handleMenuDuplicate = async (formDoc) => {
    setBusyMenuFormId(formDoc.id);
    try {
      await onDuplicateForm(formDoc);
      setOpenFormMenuId('');
    } catch {
      // Error surfaced via toast and Firestore error logger
    } finally {
      setBusyMenuFormId('');
    }
  };

  const handleMenuDelete = async (formDoc) => {
    setBusyMenuFormId(formDoc.id);
    try {
      await onDeleteForm(formDoc.id);
      setOpenFormMenuId('');
    } finally {
      setBusyMenuFormId('');
    }
  };

  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} />
      <aside ref={drawerRef} className="workspace-drawer" aria-label="Workspace sidebar">
        {/* Notion-style Workspace Switcher Header */}
        <div className="workspace-drawer-head" ref={workspacePickerRef}>
          <button
            type="button"
            className="workspace-switcher-btn"
            aria-haspopup="menu"
            aria-expanded={workspaceMenuOpen}
            onClick={() => {
              setWorkspaceMenuOpen((prev) => !prev);
              setOpenFormMenuId('');
              setConfirmDeleteWsId('');
            }}
          >
            <span className="workspace-switcher-name">{activeWorkspace.name}</span>
            <ChevronsUpDown size={13} className="workspace-switcher-chevron" />
          </button>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
            <button
              type="button"
              className="btn btn-outline btn-xs"
              onClick={onCreateBlankForm}
            >
              <Plus size={13} /> Blank
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="Close workspace drawer"
              onClick={onClose}
            >
              <X size={16} />
            </button>
          </div>

          {workspaceMenuOpen && (
            <div className="workspace-popover" role="menu" aria-label="Switch or manage workspaces">
              <div className="workspace-popover-header">
                <span>Workspaces</span>
                <span className="workspace-popover-sub">
                  {user?.email || 'Local'}
                </span>
              </div>

              <div className="workspace-popover-list">
                {workspaces.map((ws) => {
                  const isCurrent = ws.id === activeWorkspace.id;
                  const isRenaming = renamingWorkspaceId === ws.id;
                  const isConfirmingDelete = confirmDeleteWsId === ws.id;

                  if (isRenaming) {
                    return (
                      <form
                        key={ws.id}
                        className="workspace-inline-form"
                        onSubmit={(e) => handleSubmitRenameWorkspace(e, ws.id)}
                      >
                        <input
                          type="text"
                          className="workspace-inline-input"
                          value={renameDraft}
                          maxLength={80}
                          autoFocus
                          aria-label="Workspace name"
                          onChange={(e) => setRenameDraft(e.target.value)}
                        />
                        <button
                          type="submit"
                          className="icon-btn"
                          title="Save workspace name"
                          aria-label="Save workspace name"
                        >
                          <Check size={14} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          title="Cancel rename"
                          aria-label="Cancel rename"
                          onClick={() => setRenamingWorkspaceId('')}
                        >
                          <X size={14} />
                        </button>
                      </form>
                    );
                  }

                  return (
                    <div
                      key={ws.id}
                      className={`workspace-popover-row ${isCurrent ? 'active' : ''}`}
                    >
                      <button
                        type="button"
                        role="menuitemradio"
                        aria-checked={isCurrent}
                        className="workspace-popover-select"
                        onClick={() => {
                          onSelectWorkspace(ws.id);
                          setWorkspaceMenuOpen(false);
                          setConfirmDeleteWsId('');
                        }}
                      >
                        <span className="workspace-popover-name">{ws.name}</span>
                        {isCurrent && <Check size={13} className="workspace-check" />}
                      </button>

                      <div className="workspace-row-actions">
                        <button
                          type="button"
                          className="workspace-action-btn"
                          title="Rename workspace"
                          aria-label={`Rename ${ws.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteWsId('');
                            setRenamingWorkspaceId(ws.id);
                            setRenameDraft(ws.name);
                          }}
                        >
                          <Pencil size={12} />
                        </button>

                        {workspaces.length > 1 && (
                          isConfirmingDelete ? (
                            <button
                              type="button"
                              className="workspace-confirm-del"
                              aria-label={`Confirm delete ${ws.name}`}
                              onClick={async (e) => {
                                e.stopPropagation();
                                await onDeleteWorkspace(ws.id);
                                setConfirmDeleteWsId('');
                              }}
                            >
                              Delete?
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="workspace-action-btn danger"
                              title="Delete workspace"
                              aria-label={`Delete ${ws.name}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmDeleteWsId(ws.id);
                              }}
                            >
                              <Trash2 size={12} />
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="workspace-popover-footer">
                {creatingWorkspace ? (
                  <form
                    className="workspace-inline-form"
                    onSubmit={handleSubmitCreateWorkspace}
                  >
                    <input
                      type="text"
                      className="workspace-inline-input"
                      placeholder="Workspace name..."
                      value={newWorkspaceName}
                      maxLength={80}
                      autoFocus
                      aria-label="New workspace name"
                      onChange={(e) => setNewWorkspaceName(e.target.value)}
                    />
                    <button type="submit" className="btn btn-primary btn-xs">
                      Add
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="Cancel new workspace"
                      onClick={() => {
                        setCreatingWorkspace(false);
                        setNewWorkspaceName('');
                      }}
                    >
                      <X size={14} />
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    className="workspace-popover-add"
                    onClick={() => {
                      setRenamingWorkspaceId('');
                      setConfirmDeleteWsId('');
                      setCreatingWorkspace(true);
                    }}
                  >
                    <Plus size={14} />
                    <span>New workspace</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Forms in Active Workspace */}
        <div className="drawer-section-head">
          <p className="drawer-section-label">Forms</p>
          <span className="drawer-section-count tabular-nums">
            {visibleForms.length + (showUnsavedDraftRow ? 1 : 0)}
          </span>
        </div>

        <div className="drawer-form-list">
          {showUnsavedDraftRow && (
            <div className="drawer-form-row" data-form-menu-root>
              <button
                type="button"
                className="drawer-form-item active"
                style={{ flex: 1, minWidth: 0 }}
                onClick={() => onSelectForm(null)}
              >
                <span className="drawer-form-title">
                  {workingForm.title || 'Untitled'}
                </span>
                <span className="inline-status" style={{ fontSize: 11.5 }}>
                  Draft
                </span>
              </button>

              <button
                type="button"
                className={`drawer-more-btn ${openFormMenuId === workingForm.id ? 'open' : ''}`}
                title="Form actions"
                aria-label={`Actions for ${workingForm.title || 'Untitled'}`}
                aria-haspopup="menu"
                aria-expanded={openFormMenuId === workingForm.id}
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenFormMenuId((prev) => (prev === workingForm.id ? '' : workingForm.id));
                }}
              >
                <MoreHorizontal size={15} />
              </button>

              {openFormMenuId === workingForm.id && (
                <div className="drawer-row-menu" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    className="drawer-row-menu-item"
                    disabled={busyMenuFormId === workingForm.id}
                    onClick={() => handleMenuPublishToggle({ ...workingForm, isUnsavedDraft: true })}
                  >
                    <Globe size={14} />
                    <span>Publish</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="drawer-row-menu-item danger"
                    disabled={busyMenuFormId === workingForm.id}
                    onClick={() => handleMenuDelete({ ...workingForm, isUnsavedDraft: true })}
                  >
                    <Trash2 size={14} />
                    <span>Delete</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {visibleForms.map((f, idx) => {
            const isActive = workingForm.id === f.id;
            const isPublished = f.status === 'PUBLISHED';
            const isSuspended = isPublished && Boolean(f.isClosed);
            const isLive = isPublished && !isSuspended;
            const menuOpen = openFormMenuId === f.id;
            const isBusy = busyMenuFormId === f.id;
            const dropUp = visibleForms.length > 2 && idx >= visibleForms.length - 2;

            return (
              <div key={f.id} className="drawer-form-row" data-form-menu-root>
                <button
                  type="button"
                  className={`drawer-form-item ${isActive ? 'active' : ''}`}
                  style={{ flex: 1, minWidth: 0 }}
                  onClick={() => {
                    setOpenFormMenuId('');
                    onSelectForm(f);
                  }}
                >
                  <span className="drawer-form-title">{f.title || 'Untitled'}</span>
                  <span
                    className={`inline-status ${isLive ? 'live' : isSuspended ? 'suspended' : ''}`}
                    style={{ fontSize: 11 }}
                  >
                    {isLive ? 'Live' : isSuspended ? 'Suspended' : 'Draft'}
                  </span>
                </button>

                <button
                  type="button"
                  className={`drawer-more-btn ${menuOpen ? 'open' : ''}`}
                  title="Form actions"
                  aria-label={`Actions for ${f.title || 'Untitled'}`}
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpenFormMenuId((prev) => (prev === f.id ? '' : f.id));
                  }}
                >
                  <MoreHorizontal size={15} />
                </button>

                {menuOpen && (
                  <div className={`drawer-row-menu ${dropUp ? 'drop-up' : ''}`} role="menu">
                    <button
                      type="button"
                      role="menuitem"
                      className="drawer-row-menu-item"
                      disabled={isBusy}
                      onClick={() => handleMenuPublishToggle(f)}
                    >
                      {isLive ? (
                        <PauseCircle size={14} />
                      ) : isSuspended ? (
                        <PlayCircle size={14} />
                      ) : (
                        <Globe size={14} />
                      )}
                      <span>{isLive ? 'Suspend' : isSuspended ? 'Resume' : 'Publish'}</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="drawer-row-menu-item"
                      disabled={isBusy}
                      onClick={() => handleMenuDuplicate(f)}
                    >
                      <Copy size={14} />
                      <span>Duplicate</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="drawer-row-menu-item danger"
                      disabled={isBusy}
                      onClick={() => handleMenuDelete(f)}
                    >
                      <Trash2 size={14} />
                      <span>Delete</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}

          {!showUnsavedDraftRow && visibleForms.length === 0 && (
            <div className="drawer-empty-state">
              <p>No forms in this workspace yet.</p>
              <button
                type="button"
                className="btn btn-outline btn-xs"
                onClick={onCreateBlankForm}
              >
                <Plus size={13} /> New form
              </button>
            </div>
          )}
        </div>

        {/* Bottom Actions */}
        <div
          style={{
            borderTop: '1px solid var(--border-subtle)',
            paddingTop: 14,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <button
            type="button"
            className="drawer-form-item"
            onClick={() => {
              onOpenTemplates();
              onClose();
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <LayoutGrid size={15} /> Browse templates
            </span>
          </button>

          <a
            href="https://isiform.malim.my/services"
            target="_blank"
            rel="noopener noreferrer"
            className="drawer-form-item"
            style={{ textDecoration: 'none' }}
            onClick={onClose}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <Briefcase size={15} /> Request for services
            </span>
            <ExternalLink size={13} style={{ color: 'var(--fg-muted)', flexShrink: 0 }} />
          </a>

          {user ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0 8px',
                fontSize: 12.5,
                color: 'var(--fg-secondary)',
              }}
            >
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {user.email || user.displayName}
              </span>
              <button type="button" className="icon-btn" title="Sign out" onClick={onSignOut}>
                <LogOut size={15} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-outline"
              style={{ width: '100%' }}
              onClick={onSignIn}
            >
              <LogIn size={15} /> Sign in with Google
            </button>
          )}
        </div>
      </aside>
    </>
  );
}
