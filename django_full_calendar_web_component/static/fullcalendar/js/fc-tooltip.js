class FCTooltip extends BaseTooltip {
  static TOOLTIP_INSTANCES = {};
  static DATE_FORMAT = {
    month: "numeric",
    year: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  };

  static templates = null;

  static getInstance(eventInfo) {
    const instanceId = eventInfo?._instance?.instanceId || eventInfo?.id;
    return FCTooltip.TOOLTIP_INSTANCES[instanceId] || null;
  }

  static disposeAll() {
    Object.values(FCTooltip.TOOLTIP_INSTANCES).forEach((tooltip) =>
      tooltip.dispose(),
    );
  }

  /**
   * The event instance from FullCalendar
   */
  eventInfo = null;

  /**
   * Extra information to display in the tooltip
   */
  extraInfo = null;

  /**
   * Permissions for the current user, used to determine available actions
   */
  permissions = null;

  _viewMode = "info";

  /**
   * The current view mode of the tooltip, either "info" or "edit"
   */
  get viewMode() {
    return this._viewMode;
  }

  set viewMode(value) {
    this._viewMode = value;
    this.render(); // Directly call render when value changes
  }

  constructor(el, eventInfo, extraInfo, permissions, calendarElement) {
    super(el);
    this.eventInfo = eventInfo;
    this.extraInfo = extraInfo;
    this.permissions = permissions;
    this.calendarElement = calendarElement || el?.closest?.("calendar-element");

    // Initialize templates
    this.initTemplates();

    // Create tooltip and setup listeners
    this.createTooltip();
    this.setupTooltipListeners();

    // Store instance in static map for easy access
    const instanceId = eventInfo?._instance?.instanceId || eventInfo?.id;
    if (instanceId) {
      FCTooltip.TOOLTIP_INSTANCES[instanceId] = this;
    }
  }

  initTemplates() {
    // Initialize Handlebars templates only once
    if (!FCTooltip.templates) {
      FCTooltip.templates = {};

      // Register all partials first
      const partials = document.querySelectorAll(
        'script[data-component="fctooltip"][data-type="partial"]',
      );
      partials.forEach((partial) => {
        const name = partial.getAttribute("data-name");
        Handlebars.registerPartial(name, partial.innerHTML);
      });

      // Then compile all templates
      const templates = document.querySelectorAll(
        'script[data-component="fctooltip"][data-type="template"]',
      );
      templates.forEach((template) => {
        const name = template.getAttribute("data-name");
        FCTooltip.templates[name] = Handlebars.compile(template.innerHTML);
      });
    }
  }

  createTooltip() {
    const tooltip = document.createElement("div");
    tooltip.className = "fc-tooltip";
    document.body.appendChild(tooltip);
    this.tooltip = tooltip;

    // Initial render
    this.render();
  }

  // Main render method that chooses the appropriate template
  render() {
    if (this.viewMode === "edit") {
      this.renderEditView();
    } else {
      this.renderInfoView();
    }
  }

  // Template for the info view using Handlebars
  renderInfoView() {
    const { eventInfo, extraInfo, permissions } = this;

    const startDate = eventInfo.start
      ? FullCalendar.formatDate(eventInfo.start, FCTooltip.DATE_FORMAT)
      : "";

    const endDate = eventInfo.end
      ? FullCalendar.formatDate(eventInfo.end, FCTooltip.DATE_FORMAT)
      : "";

    // Clear previous content
    this.tooltip.innerHTML = "";

    // Build actions based on permissions
    const actions = [];

    if (permissions.canEdit) {
      actions.push({
        label: "Edit event",
        icon: "edit",
        callback: () => {
          this.viewMode = "edit";
        },
      });
    }

    if (permissions.canDelete) {
      actions.push({
        label: "Delete event",
        icon: "trash-alt",
        callback: () => this.handleDeleteEvent(),
      });
    }

    // Optional navigation actions supplied by the calendar consumer.
    const customActions = eventInfo.extendedProps?.actions;

    if (
      !this.calendarElement?.hasAttribute("readonly") &&
      Array.isArray(customActions)
    ) {
      for (const action of customActions) {
        if (
          !action ||
          typeof action.label !== "string" ||
          !action.label.trim() ||
          typeof action.url !== "string" ||
          !action.url.startsWith("/") ||
          action.url.startsWith("//")
        ) {
          continue;
        }

        let target;
        try {
          target = new URL(action.url, window.location.origin);
        } catch {
          continue;
        }

        if (target.origin !== window.location.origin) {
          continue;
        }

        actions.push({
          label: action.label,
          icon: action.icon || "external-link-alt",
          callback: () => window.location.assign(target.href),
        });
      }
    }

    this.tooltip.innerHTML = FCTooltip.templates.infoView({
      title: eventInfo.title,
      color: eventInfo.color || eventInfo.backgroundColor,
      actions: actions,
      extraInfo: extraInfo,
      startDate: startDate,
      endDate: endDate,
    });

    // Add event listeners to action buttons
    actions.forEach((action, index) => {
      const actionButton = this.tooltip.querySelector(
        `[data-action-index="${index}"]`,
      );
      if (actionButton) {
        actionButton.addEventListener("click", (e) => {
          e.stopPropagation();
          action.callback();
        });
      }
    });

    // Add close button handler
    const closeButton = this.tooltip.querySelector(".close-btn");
    if (closeButton) {
      closeButton.addEventListener("click", () => this.hideTooltip());
    }
  }

  // Template for the edit view using Handlebars
  renderEditView() {
    // Clear previous content
    this.tooltip.innerHTML = "";

    // Format dates for input fields safely to local YYYY-MM-DDTHH:MM
    const formatDateTimeForInput = (date) => {
      if (!date) return "";
      const d = date instanceof Date ? date : new Date(date);
      if (isNaN(d.getTime())) return "";
      const pad = (n) => String(n).padStart(2, "0");
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    };

    const start = this.eventInfo.start;
    const end = this.eventInfo.end || (start ? new Date(start.getTime() + 3600000) : null);

    this.tooltip.innerHTML = FCTooltip.templates.editView({
      color: this.eventInfo.color || this.eventInfo.backgroundColor,
      actions: [], // No actions for edit view
      startDateInput: formatDateTimeForInput(start),
      endDateInput: formatDateTimeForInput(end),
      extra_experimental_hours: this.eventInfo.extendedProps?.extra_experimental_hours ?? 0,
      sample_preparation_hours: this.eventInfo.extendedProps?.sample_preparation_hours ?? 0,
      data_analysis_hours: this.eventInfo.extendedProps?.data_analysis_hours ?? 0,
      note: this.eventInfo.extendedProps?.note ?? "",
    });

    // Add close button handler
    const closeButton = this.tooltip.querySelector(".close-btn");
    if (closeButton) {
      closeButton.addEventListener("click", () => this.hideTooltip());
    }

    // Add form button handlers
    const form = this.tooltip.querySelector("form");
    const saveButton = form.querySelector("#save-btn");
    saveButton.addEventListener("click", (e) => {
      e.preventDefault();
      this.handleSaveEvent(form);
    });

    const cancelButton = form.querySelector("#cancel-btn");
    cancelButton.addEventListener("click", (e) => {
      e.preventDefault();
      this.viewMode = "info";
    });

    const tooltipPosition = this.getTooltipPosition();
    this.showTooltip(tooltipPosition.x, tooltipPosition.y);
  }

  // Handler for saving event changes
  handleSaveEvent(form) {
    // Get form values
    const startInput = form.querySelector("#event-start").value;
    const endInput = form.querySelector("#event-end").value;
    const extra_experimental_hours = form.querySelector("#event-extra-experimental-hours").value;
    const sample_preparation_hours = form.querySelector("#event-sample-preparation-hours").value;
    const data_analysis_hours = form.querySelector("#event-data-analysis-hours").value;
    const note = form.querySelector("#event-note").value;

    // Validate dates
    if (!startInput || !endInput) {
      alert("Both start and end dates are required");
      return;
    }

    const newStart = new Date(startInput);
    const newEnd = new Date(endInput);

    // Validate end is after start
    if (newEnd <= newStart) {
      alert("End date must be after start date");
      return;
    }

    const extra_hours = extra_experimental_hours ? parseInt(extra_experimental_hours, 10) : 0;
    const prep_hours = sample_preparation_hours ? parseInt(sample_preparation_hours, 10) : 0;
    const analysis_hours = data_analysis_hours ? parseInt(data_analysis_hours, 10) : 0;

    const calendar = this.calendarElement || this.eventElem?.closest("calendar-element");

    // Suppress intermediate eventChange triggers during batch property updates
    if (calendar) {
      calendar._suppressEventChange = true;
    }

    try {
      // Update event dates using FullCalendar API
      this.eventInfo.setDates(newStart, newEnd);
      this.eventInfo.setExtendedProp("extra_experimental_hours", extra_hours);
      this.eventInfo.setExtendedProp("sample_preparation_hours", prep_hours);
      this.eventInfo.setExtendedProp("data_analysis_hours", analysis_hours);
      this.eventInfo.setExtendedProp("note", note);
    } finally {
      if (calendar) {
        calendar._suppressEventChange = false;
      }
    }

    // Trigger a single consolidated eventChange
    if (calendar && typeof calendar.handleEventChange === "function") {
      calendar.handleEventChange({ event: this.eventInfo });
    }

    // Switch back to info view
    this.viewMode = "info";
  }

  // Handler for deleting an event
  handleDeleteEvent() {
    if (window.confirm("Are you sure you want to delete this event?")) {
      // Dispatch a custom event for deletion
      this.eventInfo.remove();

      // Hide tooltip after deletion request
      this.hideTooltip();
    }
  }

  setupTooltipListeners() {
    this.eventElem.addEventListener("click", this.handleEventClick);
  }

  dispose() {
    this.eventElem.removeEventListener("click", this.handleEventClick);
    this.removeListeners();
    this.tooltip.remove();
    const instanceId = this.eventInfo?._instance?.instanceId || this.eventInfo?.id;
    if (instanceId) {
      delete FCTooltip.TOOLTIP_INSTANCES[instanceId];
    }
  }
}
